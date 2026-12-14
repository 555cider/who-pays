import { Participant, GameResult } from '../../types';
import { Rng, rand, randInt, randRange } from '../../utils/random';
import { rankedResults } from '../shared/suspense';

/**
 * Bomb pass. Each round a lit bomb hops between everyone still in (never back to the one who just threw it), faster
 * and faster, and goes off on whoever holds it when its hidden fuse runs out: that player pays and leaves. 당첨 인원 k
 * means k rounds; the first one blown up is 꼴등, the next one rank n-1, and so on. The survivors rank by the time they
 * held the bomb over the whole game, shortest first (a tie: the one who let go of it first; never held: drawn).
 *
 * Fair by construction: at a round's start the engine draws the one it goes off on and the first holder, each uniformly
 * and on their own, then a hop path between them; the fuse and the hop times depend on neither. The heat the screen
 * shows (faster hops, the fuse burning down) follows the round's shortest possible fuse, so it never tells when the
 * bomb goes off, only that it can.
 *
 * The game always pays the ones blown up (`fixedLoser`), so the lobby's rank is not read.
 * Pure TS: rng injected, time flows only through update(dt), a single finish event.
 */

/** Hop interval while the heat is low / full (seconds); each hold is stretched or cut by HOLD_JITTER */
export const HOP_SLOW = 0.8;
export const HOP_FAST = 0.3;
const HOLD_JITTER: [number, number] = [0.75, 1.3];
/** Longest flight of a throw, and its share of the hop interval */
const FLIGHT_MAX = 0.3;
const FLIGHT_SHARE = 0.5;
/** The bomb dropping from the mat into the first holder's hands, and the time they hold it before the first throw */
const DROP_FLIGHT = 0.45;
const ROUND_LEAD = 0.95;
/** Fuse of the last round, and of the rounds before it (seconds; uniform in the range, hidden) */
export const FUSE_FINAL: [number, number] = [7, 11.5];
export const FUSE_EARLY: [number, number] = [4.5, 7.5];
/** Freeze between the fuse running out and the blast: the bomb swells in the holder's hands */
export const BRINK = 1;
/** Pause after a blast before the next round */
export const BLAST_PAUSE = 1.8;

export type BombPhase = 'fuse' | 'brink' | 'pause' | 'done';

export interface BombPlayer {
  participant: Participant;
  seat: number;
  alive: boolean;
  /** Seconds the player has held the bomb (in the hands, not in the air), over every round */
  held: number;
  /** Game time the player last threw the bomb on (Infinity = never) */
  letGo: number;
  /** Round the bomb went off on this player (1-based) */
  blownIn?: number;
  rank?: number;
  outAt?: number;
}

export type BombEvent =
  /** final = the last round (round k) */
  | { type: 'round'; round: number; holder: string; alive: number; final: boolean }
  | { type: 'hop'; from: string; to: string; heat: number }
  /** The fuse ran out: the bomb swells on the holder before it goes off */
  | { type: 'brink'; holder: string }
  /** The bomb went off on `id`, who pays at `rank` and leaves; final = the last round */
  | { type: 'blast'; id: string; rank: number; round: number; final: boolean }
  /** Everyone blown up, best rank first (from `rank`) */
  | { type: 'finish'; targets: string[]; rank: number };

/** Walks of `steps` hops between two players among `m` (no hop to oneself), over (m-1)^steps: same = back to the start */
function walks(m: number, steps: number, same: boolean): number {
  const q = (-1 / (m - 1)) ** steps;
  return same ? (1 + (m - 1) * q) / m : (1 - q) / m;
}

export class BombGame {
  public readonly players: BombPlayer[];
  /** 당첨 인원 = rounds */
  public readonly targetCount: number;
  public phase: BombPhase = 'pause';
  public elapsed = 0;
  public round = 0;
  /** Seconds into the current round's fuse */
  public roundTime = 0;
  /** Current holder (or the one it is flying to) */
  public holder = '';
  /** Who threw it; '' = dropped in from the mat */
  public hopFrom = '';
  /** Seconds since the bomb left hopFrom */
  public sinceHop = 0;
  /** Flight time of the current throw */
  public flight = DROP_FLIGHT;
  /** Everyone blown up, best rank first (set at finish) */
  public targetIds: string[] = [];

  private readonly rng: Rng;
  /** Shortest fuse of the current round: the heat is full there */
  private fuseLo = 1;
  /** When the bomb goes off this round */
  private blastAt = 0;
  /** This round's throws still to come: time and receiver */
  private throws: { at: number; to: string }[] = [];
  private pauseLeft = 0;
  private brinkLeft = 0;
  /** Draw order for survivors who never held the bomb */
  private readonly draw: Map<string, number>;
  private pendingFinish: BombEvent | null = null;
  private finishSent = false;

  /** `_targetRank` is part of every engine's signature; the bomb pays the ones it blows up whatever the lobby picked */
  constructor(participants: Participant[], _targetRank = participants.length, rng: Rng = rand, targetCount = 1) {
    this.rng = rng;
    const n = participants.length;
    this.targetCount = Math.max(1, Math.min(Math.round(targetCount) || 1, n - 1));
    this.players = participants.map((p, seat) => ({ participant: p, seat, alive: true, held: 0, letGo: Infinity }));
    this.draw = new Map(participants.map((p) => [p.id, rng()]));
    if (n <= 1) {
      this.phase = 'done';
      const only = this.players[0];
      if (only) {
        only.rank = 1;
        only.outAt = 0;
        only.alive = false;
        this.targetIds = [only.participant.id];
      }
      this.pendingFinish = { type: 'finish', targets: this.targetIds, rank: 1 };
    }
  }

  get alive(): BombPlayer[] {
    return this.players.filter((p) => p.alive);
  }

  get isFinished(): boolean {
    return this.phase === 'done';
  }

  /** The current (or next) round is the last one */
  get isFinalRound(): boolean {
    return this.round >= this.targetCount || (this.phase === 'pause' && this.round + 1 >= this.targetCount);
  }

  /** 0..1 heat the screen shows: full at the round's shortest fuse, so it never gives the real one away */
  get heat(): number {
    if (this.phase === 'brink') return 1;
    return this.phase === 'fuse' ? Math.min(1, this.roundTime / this.fuseLo) : 0;
  }

  /** 0..1 progress of the brink freeze */
  get brinkT(): number {
    return this.phase === 'brink' ? Math.min(1, 1 - this.brinkLeft / BRINK) : 0;
  }

  /** 0..1 progress of the current flight (1 = in the hands) */
  get flightT(): number {
    return Math.min(1, this.sinceHop / this.flight);
  }

  /** Seconds left in the pause between rounds */
  get pauseRemaining(): number {
    return this.phase === 'pause' ? Math.max(0, this.pauseLeft) : 0;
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

    if (this.phase === 'pause') {
      this.pauseLeft -= dt;
      if (this.pauseLeft <= 0) this.startRound(ev);
      return ev;
    }

    if (this.phase === 'brink') {
      this.brinkLeft -= dt;
      if (this.brinkLeft <= 0) this.blast(ev);
      return ev;
    }

    // fuse: the holder's clock runs while the bomb is in their hands
    const inHands = this.sinceHop >= this.flight;
    this.sinceHop += dt;
    this.roundTime += dt;
    if (inHands) this.find(this.holder).held += dt;
    if (this.roundTime >= this.blastAt) {
      this.phase = 'brink';
      this.brinkLeft = BRINK;
      ev.push({ type: 'brink', holder: this.holder });
      return ev;
    }
    const next = this.throws[0];
    if (next && this.roundTime >= next.at) {
      this.throws.shift();
      const heat = this.heat;
      this.find(this.holder).letGo = this.elapsed;
      ev.push({ type: 'hop', from: this.holder, to: next.to, heat });
      this.hopFrom = this.holder;
      this.holder = next.to;
      this.sinceHop = 0;
      this.flight = this.flightAfter(next.at);
    }
    return ev;
  }

  private find(id: string): BombPlayer {
    return this.players.find((p) => p.participant.id === id)!;
  }

  /** Hop interval for a throw at `t` seconds into the round */
  private intervalAt(t: number): number {
    const heat = Math.min(1, t / this.fuseLo);
    return (HOP_SLOW + (HOP_FAST - HOP_SLOW) * heat) * randRange(HOLD_JITTER[0], HOLD_JITTER[1], this.rng);
  }

  /** Flight of the throw at `at`: the next throw's time is already drawn, so the flight takes its share of the gap */
  private flightAfter(at: number): number {
    const next = this.throws[0]?.at ?? at + HOP_FAST;
    return Math.min(FLIGHT_MAX, (next - at) * FLIGHT_SHARE);
  }

  private startRound(ev: BombEvent[]) {
    const alive = this.alive;
    const m = alive.length;
    this.round++;
    this.phase = 'fuse';
    const final = this.round >= this.targetCount;
    const [lo, hi] = final ? FUSE_FINAL : FUSE_EARLY;
    this.fuseLo = lo;
    const fuse = randRange(lo, hi, this.rng);

    // Throw times, all drawn before anyone is: they and the fuse say nothing about who it goes off on
    const times: number[] = [];
    for (let t = ROUND_LEAD; t < fuse; t += this.intervalAt(t)) times.push(t);
    const first = alive[randInt(m, this.rng)].participant.id;
    const victim = alive[randInt(m, this.rng)].participant.id;
    // No path of that length from the first holder to the one it goes off on (two players: the parity): one more throw
    if (walks(m, times.length, first === victim) === 0) times.push(times[times.length - 1] + this.intervalAt(fuse));

    // A uniform hop path from `first` to `victim`: each step weighs the ways left to finish on time
    const ids = alive.map((p) => p.participant.id);
    const path: string[] = [];
    let at = first;
    for (let left = times.length; left > 0; left--) {
      const options = ids.filter((id) => id !== at);
      const weights = options.map((id) => walks(m, left - 1, id === victim));
      let r = this.rng() * weights.reduce((a, b) => a + b, 0);
      // rounding can leave r past the end: the last option that still finishes on time
      let pick = -1;
      weights.forEach((w, i) => {
        if (w > 0 && (pick < 0 || r >= 0)) pick = i;
        r -= w;
      });
      at = options[pick];
      path.push(at);
    }
    this.throws = times.map((t, i) => ({ at: t, to: path[i] }));

    // It goes off once it is in the victim's hands, at the fuse's end or just after they catch it
    const lastThrow = times[times.length - 1];
    const caught = lastThrow + Math.min(FLIGHT_MAX, HOP_FAST * FLIGHT_SHARE);
    this.blastAt = Math.max(fuse, caught + randRange(0.15, 0.45, this.rng));

    this.roundTime = 0;
    this.holder = first;
    this.hopFrom = '';
    this.sinceHop = 0;
    this.flight = DROP_FLIGHT;
    ev.push({ type: 'round', round: this.round, holder: first, alive: m, final });
  }

  private blast(ev: BombEvent[]) {
    const p = this.find(this.holder);
    const n = this.players.length;
    const final = this.round >= this.targetCount;
    p.alive = false;
    p.blownIn = this.round;
    p.rank = n - this.round + 1;
    p.outAt = this.elapsed;
    ev.push({ type: 'blast', id: p.participant.id, rank: p.rank, round: this.round, final });
    if (!final) {
      this.holder = '';
      this.hopFrom = '';
      this.phase = 'pause';
      this.pauseLeft = BLAST_PAUSE;
      return;
    }
    // The survivors rank by the time they held it
    const order = this.alive.sort(
      (a, b) =>
        a.held - b.held ||
        a.letGo - b.letGo ||
        (this.draw.get(a.participant.id) ?? 0) - (this.draw.get(b.participant.id) ?? 0),
    );
    order.forEach((q, i) => {
      q.alive = false;
      q.rank = i + 1;
      q.outAt = this.elapsed;
    });
    const blown = this.players.filter((q) => q.blownIn).sort((a, b) => a.rank! - b.rank!);
    this.targetIds = blown.map((q) => q.participant.id);
    this.phase = 'done';
    this.finishSent = true;
    ev.push({ type: 'finish', targets: this.targetIds, rank: n - this.targetCount + 1 });
  }

  results(): GameResult[] {
    const k = this.targetCount;
    return rankedResults(
      this.players,
      (p) => (p.blownIn ? (p.outAt ?? this.elapsed) : p.held),
      (p) => {
        if (this.players.length === 1) return undefined;
        if (p.blownIn) return k > 1 ? `${p.blownIn}번째 폭발` : '폭발';
        return `폭탄 ${p.held.toFixed(1)}초`;
      },
    );
  }
}
