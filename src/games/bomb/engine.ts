import { Participant, GameResult } from '../../types';
import { Rng, rand, randInt, randRange, shuffle } from '../../utils/random';
import { exitKind, rankedResults, suspenseRankOrder } from '../shared/suspense';

/**
 * Bomb pass with the shared suspense rule (shared/suspense.ts): the bet rank is decided last.
 *
 * Players sit in a circle. Each round one player leaves, taking the next rank of
 * `suspenseRankOrder(n, targetRank)`:
 *  - 'blast' round (rank worse than the bet): a lit bomb hops between players and goes off on the holder → 탈락
 *  - 'escape' round (rank better than the bet): a 탈출권 hops around, slowing down; whoever holds it
 *    when it stops escapes → 탈출
 *  - 'duel' (the last two): the bomb hops between them, freezes on the holder ('brink'), then
 *    target > 1: the other one escapes just before the blast and the holder takes the bet rank (펑)
 *    target = 1: the holder blows up as 2등 and the survivor is crowned 1등
 *
 * Pure TS: rng injected, time flows only through update(dt), a single finish event.
 */

/** Bomb hop interval at the start / end of a fuse (seconds) — the bomb speeds up */
export const HOP_SLOW = 0.36;
export const HOP_FAST = 0.1;
/** 탈출권 hop interval at the start / end — it slows down like a roulette */
export const TICKET_FAST = 0.12;
export const TICKET_SLOW = 0.5;
/** Part of a hop interval the token spends in the air */
export const FLIGHT_SHARE = 0.72;
/** Pause after a player leaves */
const LEAVE_PAUSE = 0.95;
/** Pause before the duel ("마지막 두 명!") */
export const DUEL_INTRO = 1.7;
/** Freeze between the duel's fuse running out and the blast */
export const BRINK = 1.3;
/** Time from round start (token dropped to the first holder) to the first hop */
const ROUND_LEAD = 0.45;

export type RoundKind = 'blast' | 'escape' | 'duel';
export type BombPhase = 'fuse' | 'brink' | 'pause' | 'done';

export interface BombPlayer {
  participant: Participant;
  seat: number;
  alive: boolean;
  /** How the player left: 'out' blown up (worse than the bet), 'safe' escaped, 'target' took the bet rank */
  exit?: 'out' | 'safe' | 'target';
  /** 1 = first to leave */
  exitNo?: number;
  rank?: number;
  outAt?: number;
}

export type BombEvent =
  | { type: 'round'; round: number; kind: RoundKind; holder: string; alive: number }
  | { type: 'hop'; from: string; to: string; burn: number }
  /** Duel fuse ran out: the bomb freezes on the holder before the blast */
  | { type: 'brink'; holder: string }
  /** A player leaves with a rank: 'out' = blown up (탈락), 'safe' = escaped (탈출); final = part of the duel */
  | { type: 'leave'; id: string; rank: number; kind: 'out' | 'safe'; exitNo: number; final: boolean }
  /** The bet rank is decided; blast = the bomb goes off on that player (target > 1), else crowned */
  | { type: 'finish'; target: string; rank: number; blast: boolean };

export class BombGame {
  public readonly players: BombPlayer[];
  public readonly targetRank: number;
  public phase: BombPhase = 'pause';
  public kind: RoundKind = 'blast';
  public elapsed = 0;
  public round = 0;
  /** Current holder (or landing target while in the air) */
  public holder = '';
  /** Seat the token flew from; '' = dropped in from the centre */
  public hopFrom = '';
  /** Seconds since the token left hopFrom */
  public sinceHop = 0;
  /** Flight time of the current hop */
  public flight = 0.3;
  /** Player who takes the bet rank (set at finish) */
  public targetId = '';

  private readonly order: number[];
  private readonly rng: Rng;
  private fuse = 0;
  private roundTime = 0;
  private nextHopIn = 0;
  private pauseLeft = 0;
  private brinkLeft = 0;
  private exits = 0;
  private finishSent = false;
  private pendingFinish: BombEvent | null = null;

  constructor(participants: Participant[], targetRank = participants.length, rng: Rng = rand) {
    this.rng = rng;
    const n = participants.length;
    this.targetRank = Math.min(Math.max(1, Math.round(targetRank)), Math.max(1, n));
    this.order = suspenseRankOrder(n, this.targetRank);
    this.players = participants.map((p, seat) => ({ participant: p, seat, alive: true }));
    if (n <= 1) {
      this.phase = 'done';
      const only = this.players[0];
      if (only) {
        only.rank = 1;
        only.exit = 'target';
        only.outAt = 0;
        only.alive = false;
        this.targetId = only.participant.id;
      }
      this.pendingFinish = { type: 'finish', target: this.targetId, rank: 1, blast: false };
    } else {
      this.pauseLeft = n === 2 ? DUEL_INTRO : 0;
    }
  }

  get alive(): BombPlayer[] {
    return this.players.filter((p) => p.alive);
  }

  get isFinished(): boolean {
    return this.phase === 'done';
  }

  /** 0..1 share of the current fuse already burnt (1 while on the brink, 0 between rounds) */
  get burn(): number {
    if (this.phase === 'brink') return 1;
    return this.phase === 'fuse' ? Math.min(1, this.roundTime / this.fuse) : 0;
  }

  /** Rank the current/next non-duel round hands out (the duel hands out the last one plus the target) */
  get nextRank(): number {
    return this.order[this.exits] ?? this.targetRank;
  }

  /** Seconds left in the current pause (0 outside a pause) */
  get pauseRemaining(): number {
    return this.phase === 'pause' ? Math.max(0, this.pauseLeft) : 0;
  }

  /** 0..1 progress of the brink freeze */
  get brinkT(): number {
    return this.phase === 'brink' ? Math.min(1, 1 - this.brinkLeft / BRINK) : 0;
  }

  /** 0..1 progress of the current flight (1 = landed) */
  get flightT(): number {
    return Math.min(1, this.sinceHop / this.flight);
  }

  /** Kind of the next round, judged by the rank it hands out */
  private nextKind(): RoundKind {
    if (this.alive.length <= 2) return 'duel';
    return exitKind(this.order[this.exits], this.targetRank) === 'out' ? 'blast' : 'escape';
  }

  update(dt: number): BombEvent[] {
    const ev: BombEvent[] = [];
    if (this.phase === 'done') {
      if (!this.finishSent && this.pendingFinish) {
        this.finishSent = true;
        ev.push(this.pendingFinish);
      }
      return ev;
    }
    this.elapsed += dt;
    this.sinceHop += dt;

    if (this.phase === 'pause') {
      this.pauseLeft -= dt;
      if (this.pauseLeft <= 0) this.startRound(ev);
      return ev;
    }

    if (this.phase === 'brink') {
      this.brinkLeft -= dt;
      if (this.brinkLeft <= 0) this.resolveDuel(ev);
      return ev;
    }

    this.roundTime += dt;
    const landed = this.sinceHop >= this.flight;
    if (this.roundTime >= this.fuse) {
      // Never stop mid-air: the receiver gets it on landing.
      if (landed) this.endRound(ev);
      return ev;
    }
    this.nextHopIn -= dt;
    if (this.nextHopIn <= 0 && landed) {
      const others = this.alive.filter((p) => p.participant.id !== this.holder);
      const to = others[randInt(others.length, this.rng)].participant.id;
      const b = this.burn;
      const interval =
        this.kind === 'escape'
          ? TICKET_FAST + (TICKET_SLOW - TICKET_FAST) * b * b
          : HOP_SLOW + (HOP_FAST - HOP_SLOW) * b;
      ev.push({ type: 'hop', from: this.holder, to, burn: b });
      this.hopFrom = this.holder;
      this.holder = to;
      this.sinceHop = 0;
      this.flight = interval * FLIGHT_SHARE;
      this.nextHopIn = interval;
    }
    return ev;
  }

  private startRound(ev: BombEvent[]) {
    const alive = this.alive;
    this.round++;
    this.phase = 'fuse';
    this.kind = this.nextKind();
    this.roundTime = 0;
    this.fuse =
      this.kind === 'duel'
        ? randRange(3.6, 5.2, this.rng)
        : this.kind === 'escape'
          ? randRange(1.5, 2.5, this.rng)
          : randRange(1.3, 2.8, this.rng);
    this.holder = shuffle(alive, this.rng)[0].participant.id;
    this.hopFrom = '';
    this.sinceHop = 0;
    this.flight = 0.4;
    this.nextHopIn = ROUND_LEAD;
    ev.push({ type: 'round', round: this.round, kind: this.kind, holder: this.holder, alive: alive.length });
  }

  private leave(p: BombPlayer, rank: number, exit: 'out' | 'safe' | 'target') {
    this.exits++;
    p.alive = false;
    p.exit = exit;
    p.exitNo = this.exits;
    p.rank = rank;
    p.outAt = this.elapsed;
  }

  private endRound(ev: BombEvent[]) {
    if (this.kind === 'duel') {
      this.phase = 'brink';
      this.brinkLeft = BRINK;
      ev.push({ type: 'brink', holder: this.holder });
      if (this.targetRank > 1) {
        // The other one dashes out just before the blast.
        const other = this.alive.find((p) => p.participant.id !== this.holder)!;
        const rank = this.order[this.exits];
        this.leave(other, rank, 'safe');
        ev.push({ type: 'leave', id: other.participant.id, rank, kind: 'safe', exitNo: other.exitNo!, final: true });
      }
      return;
    }
    const p = this.players.find((x) => x.participant.id === this.holder)!;
    const rank = this.order[this.exits];
    const kind = exitKind(rank, this.targetRank);
    this.leave(p, rank, kind);
    ev.push({ type: 'leave', id: p.participant.id, rank, kind, exitNo: p.exitNo!, final: false });
    this.phase = 'pause';
    this.pauseLeft = LEAVE_PAUSE + (this.alive.length === 2 ? DUEL_INTRO : 0);
    this.holder = '';
  }

  private resolveDuel(ev: BombEvent[]) {
    const holder = this.players.find((x) => x.participant.id === this.holder)!;
    const t = this.targetRank;
    let target: BombPlayer;
    if (t > 1) {
      target = holder;
    } else {
      // 1등 bet: the holder blows up as 2등, the survivor is crowned.
      const rank = this.order[this.exits];
      this.leave(holder, rank, 'out');
      ev.push({ type: 'leave', id: holder.participant.id, rank, kind: 'out', exitNo: holder.exitNo!, final: true });
      target = this.alive[0];
    }
    this.leave(target, t, 'target');
    this.targetId = target.participant.id;
    this.phase = 'done';
    this.finishSent = true;
    ev.push({ type: 'finish', target: this.targetId, rank: t, blast: t > 1 });
  }

  results(): GameResult[] {
    const t = this.targetRank;
    /** 1-based count among players who left the same way */
    const nth = (p: BombPlayer) =>
      this.players.filter((q) => q.exit === p.exit && (q.exitNo ?? 0) <= (p.exitNo ?? 0)).length;
    return rankedResults(
      this.players,
      (p) => p.outAt ?? this.elapsed,
      (p) => {
        if (p.exit === 'target') return t > 1 ? '마지막 폭발' : '최후 생존';
        if (p.exit === 'safe') return p.exitNo === this.players.length - 1 ? '폭발 직전 탈출' : `${nth(p)}번째 탈출`;
        return `${nth(p)}번째 폭발`;
      },
    );
  }
}
