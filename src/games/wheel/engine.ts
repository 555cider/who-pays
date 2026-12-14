import { Participant, GameResult } from '../../types';
import { Rng, rand, randInt, randRange } from '../../utils/random';
import { exitKind, rankedResults, suspenseRankOrder } from '../shared/suspense';

/**
 * Prize wheel elimination: one slice per remaining player, a fixed pointer at the top.
 * Each spin stops on one slice; that player takes the next rank of `suspenseRankOrder` and the
 * slice is removed (the others re-divide). The bet rank is decided last: the name left on the
 * wheel after the final spin takes it.
 *
 *   꼴등 bet: every stop is 통과 (1등, 2등 …), the last name left pays
 *   1등 bet:  every stop is 탈락 (꼴등, …), the survivor is 1등
 *   middle:   탈락 stops first (worse ranks), then 통과 stops (better ranks)
 *
 * Several winners (`count`, the bet ranks targetRank … targetRank+count-1): the spins stop once `count` names are
 * left, and those take the bet ranks together (seat order; nobody ranked them against each other).
 *
 * The final spin (count+1 names left) is the climax: a pause, then a long spin with a slow creep
 * that stops right at a border, then the wheel collapses onto the ones left.
 *
 * Fairness: the stop slice is drawn uniformly (randInt) before the spin and the spin distance is
 * solved so the decelerating wheel stops inside that slice. Where inside the slice it stops is
 * shaped for suspense (often just short of / just past a border), which never changes who is picked.
 *
 * Angles are radians, clockwise from 12 o'clock. `angle` is the wheel rotation; the wheel-local
 * angle under the pointer is (-angle) mod 2π, so the pointer walks slices from their far edge
 * toward their start edge while the wheel turns clockwise.
 */

const TAU = Math.PI * 2;
/** Ease-out power of a spin: θ(u) = 1 − (1 − u)^p. p > 2 leaves a slow creep at the end. */
const EASE_POW = 2.7;
/** The final spin creeps much longer near the end */
const EASE_POW_FINAL = 3.8;
/** Before the first spin */
const LEAD = 0.35;
/** Pause before the final spin ("마지막 n명") */
const LEAD_FINAL = 1.6;
/** Stopped slice stays highlighted for this long */
const REVEAL = 0.75;
const REVEAL_FINAL = 1.5;
/** Removed slice shrinks while the rest grow */
const REMOVE = 0.4;
const REMOVE_FINAL = 0.9;

export type WheelKind = 'out' | 'safe';

export interface WheelPlayer {
  participant: Participant;
  seat: number;
  /** Still on the wheel (the ones left at the end stay true) */
  alive: boolean;
  /** 1 = first slice the pointer stopped on; undefined for the ones left */
  outNo?: number;
  rank?: number;
  kind?: WheelKind;
  outAt?: number;
}

export interface WheelSlice {
  id: string;
  seat: number;
  /** Wheel-local start angle (clockwise from the wheel's 12 o'clock) */
  start: number;
  width: number;
}

export type WheelEvent =
  /** count+1 names left: the pause before the final spin */
  | { type: 'climax'; ids: string[] }
  /** A spin starts. `rank`/`kind` = what the stop slice gets; `deciding` = final spin */
  | { type: 'round'; round: number; alive: number; deciding: boolean; duration: number; rank: number; kind: WheelKind }
  /** Pointer passed `count` slice borders this step; speed = current / initial angular speed */
  | { type: 'tick'; count: number; speed: number }
  /** On the final stop `left` are the names left on the wheel, who take the bet ranks */
  | { type: 'stop'; victim: string; rank: number; kind: WheelKind; outNo: number; deciding: boolean; left?: string[] }
  | { type: 'remove'; victim: string; left?: string[] }
  /** `left` took the bet ranks from `rank` on */
  | { type: 'finish'; left: string[]; rank: number };

export type WheelPhase = 'lead' | 'spin' | 'reveal' | 'remove' | 'done';

export class WheelGame {
  public readonly players: WheelPlayer[];
  public readonly targetRank: number;
  /** Bet ranks from targetRank on: the names left once the spins stop */
  public readonly count: number;
  /** Rank handed to the 1st, 2nd … stop */
  public readonly order: number[];
  public phase: WheelPhase = 'lead';
  public elapsed = 0;
  public round = 0;
  /** Wheel rotation (radians, clockwise, unbounded) */
  public angle = 0;
  /** Player picked by the current/last spin (highlighted during reveal/remove) */
  public victim = '';
  /** Stop slice drawn before the spin; the sim checks the geometry agrees */
  public planned = '';
  /** Names left on the wheel after the final spin, seat order (take the bet ranks) */
  public left: string[] = [];
  /** Whether the current round is the final spin (or its pause) */
  public deciding = false;

  /** Ids on the wheel in seat order, including a slice that is shrinking away */
  private ring: string[];
  private widths = new Map<string, number>();
  private fromW = new Map<string, number>();
  private toW = new Map<string, number>();
  private phaseT = 0;
  private phaseLen = LEAD;
  private pow = EASE_POW;
  private spinFrom = 0;
  private spinDist = 0;
  private lastIdx = -1;
  private outs = 0;
  private finishSent = false;
  /** n=count+1: the climax event for the opening pause was sent */
  private introSent = false;
  private readonly rng: Rng;

  constructor(participants: Participant[], targetRank = participants.length, rng: Rng = rand, targetCount = 1) {
    this.rng = rng;
    this.players = participants.map((p, seat) => ({ participant: p, seat, alive: true }));
    const n = this.players.length;
    this.targetRank = Math.min(Math.max(1, Math.round(targetRank) || 1), Math.max(1, n));
    // someone has to get away: at most n-1 winners, and none past the last rank
    this.count = Math.max(1, Math.min(Math.round(targetCount) || 1, n - this.targetRank + 1, n - 1));
    this.order = suspenseRankOrder(n, this.targetRank, this.count);
    this.ring = this.players.map((p) => p.participant.id);
    for (const id of this.ring) this.widths.set(id, TAU / Math.max(1, n));
    // Random starting rotation so the first slice is not always under the pointer
    this.angle = rng() * TAU;
    if (n <= 1) {
      this.phase = 'done';
      const only = this.players[0];
      if (only) {
        only.rank = this.targetRank;
        only.outAt = 0;
        this.left = [only.participant.id];
      }
    } else if (n === this.count + 1) {
      // The only spin is the final one: give it the same build-up
      this.deciding = true;
      this.phaseLen = LEAD_FINAL;
    }
  }

  get alive(): WheelPlayer[] {
    return this.players.filter((p) => p.alive);
  }

  get isFinished(): boolean {
    return this.phase === 'done';
  }

  /** 0..1 progress of the current phase */
  get phaseProgress(): number {
    return this.phaseLen > 0 ? Math.min(1, this.phaseT / this.phaseLen) : 1;
  }

  /** Current angular speed relative to the start of the spin (1 → 0); 0 outside a spin */
  get speed(): number {
    return this.phase === 'spin' ? Math.pow(1 - this.phaseProgress, this.pow - 1) : 0;
  }

  /** What the next/current stop hands out */
  get stake(): { rank: number; kind: WheelKind } | null {
    const rank = this.order[this.outs - (this.phase === 'reveal' || this.phase === 'remove' ? 1 : 0)];
    return rank === undefined ? null : { rank, kind: exitKind(rank, this.targetRank, this.count) };
  }

  /** Current slice layout (wheel-local angles) */
  slices(): WheelSlice[] {
    const out: WheelSlice[] = [];
    let a = 0;
    for (const id of this.ring) {
      const w = this.widths.get(id) ?? 0;
      out.push({ id, seat: this.seatOf(id), start: a, width: w });
      a += w;
    }
    return out;
  }

  /** Id of the slice under the pointer */
  pointed(): string {
    const idx = this.indexAt(this.angle);
    return idx >= 0 ? this.ring[idx] : '';
  }

  update(dt: number): WheelEvent[] {
    const ev: WheelEvent[] = [];
    if (this.phase === 'done') {
      if (!this.finishSent) {
        this.finishSent = true;
        ev.push({ type: 'finish', left: this.left, rank: this.targetRank });
      }
      return ev;
    }
    if (!this.introSent && this.deciding && this.round === 0) {
      this.introSent = true;
      ev.push({ type: 'climax', ids: [...this.ring] });
    }
    this.elapsed += dt;
    this.phaseT += dt;
    const k = this.phaseProgress;

    switch (this.phase) {
      case 'lead':
        if (k >= 1) this.startSpin(ev);
        break;
      case 'spin': {
        this.angle = this.spinFrom + this.spinDist * (1 - Math.pow(1 - k, this.pow));
        const idx = this.indexAt(this.angle);
        if (idx !== this.lastIdx) {
          // Borders passed since the last step (the pointer walks toward lower indices)
          const m = this.ring.length;
          const count = (((this.lastIdx - idx) % m) + m) % m || m;
          ev.push({ type: 'tick', count, speed: this.speed });
          this.lastIdx = idx;
        }
        if (k >= 1) this.stopSpin(ev);
        break;
      }
      case 'reveal':
        if (k >= 1) {
          const final = this.ring.length <= this.count + 1;
          this.phase = 'remove';
          this.phaseT = 0;
          this.phaseLen = final ? REMOVE_FINAL : REMOVE;
          const m = this.ring.length - 1;
          for (const id of this.ring) {
            this.fromW.set(id, this.widths.get(id) ?? 0);
            this.toW.set(id, id === this.victim ? 0 : TAU / m);
          }
          ev.push(
            final ? { type: 'remove', victim: this.victim, left: this.left } : { type: 'remove', victim: this.victim },
          );
        }
        break;
      case 'remove': {
        const e = k * k * (3 - 2 * k);
        for (const id of this.ring) {
          const a = this.fromW.get(id) ?? 0;
          const b = this.toW.get(id) ?? 0;
          this.widths.set(id, a + (b - a) * e);
        }
        if (k >= 1) {
          this.ring = this.ring.filter((id) => id !== this.victim);
          const m = this.ring.length;
          for (const id of this.ring) this.widths.set(id, TAU / m);
          this.widths.delete(this.victim);
          if (m <= this.count) {
            this.phase = 'done';
            this.finishSent = true;
            ev.push({ type: 'finish', left: this.left, rank: this.targetRank });
          } else if (m === this.count + 1) {
            this.phase = 'lead';
            this.phaseT = 0;
            this.phaseLen = LEAD_FINAL;
            this.deciding = true;
            ev.push({ type: 'climax', ids: [...this.ring] });
          } else {
            this.startSpin(ev);
          }
        }
        break;
      }
    }
    return ev;
  }

  private seatOf(id: string): number {
    return this.players.find((p) => p.participant.id === id)?.seat ?? 0;
  }

  /** Index into ring of the slice under the pointer for a wheel rotation */
  private indexAt(angle: number): number {
    const phi = ((-angle % TAU) + TAU) % TAU;
    let a = 0;
    for (let i = 0; i < this.ring.length; i++) {
      a += this.widths.get(this.ring[i]) ?? 0;
      if (phi < a) return i;
    }
    return this.ring.length - 1;
  }

  private startSpin(ev: WheelEvent[]) {
    const rng = this.rng;
    const m = this.ring.length;
    const n = this.players.length;
    this.round++;
    this.phase = 'spin';
    this.phaseT = 0;
    this.victim = '';
    this.deciding = m === this.count + 1;
    this.pow = this.deciding ? EASE_POW_FINAL : EASE_POW;

    // Early rounds are quicker, later ones longer; the final spin is long with a slow creep.
    const progress = n > this.count + 1 ? (n - m) / (n - this.count - 1) : 1;
    const dur = this.deciding ? randRange(5.6, 6.4, rng) : 1.7 + 0.6 * progress + rng() * 0.4;
    this.phaseLen = dur;

    // Stop slice first (uniform), then where inside it the pointer comes to rest.
    const w = TAU / m;
    const k = randInt(m, rng);
    this.planned = this.ring[k];
    const r = rng();
    // u = 0 is the edge the pointer would cross next (stopping just short of it is the tease);
    // u ≈ 1 means it only just crept over the previous border.
    let u: number;
    if (this.deciding) u = r < 0.5 ? randRange(0.015, 0.05, rng) : randRange(0.94, 0.982, rng);
    else u = r < 0.3 ? randRange(0.03, 0.12, rng) : r < 0.45 ? randRange(0.88, 0.97, rng) : randRange(0.1, 0.9, rng);
    const phi = (k + u) * w;

    const turns = Math.max(1, Math.round(dur * (this.deciding ? 0.7 : 0.85))) + randInt(2, rng);
    // Need (-end) mod τ = phi  →  end = from + turns·τ + delta
    const from = this.angle;
    const delta = (((-phi - from) % TAU) + TAU) % TAU;
    this.spinFrom = from;
    this.spinDist = turns * TAU + delta;
    this.lastIdx = this.indexAt(from);
    const rank = this.order[this.outs];
    ev.push({
      type: 'round',
      round: this.round,
      alive: m,
      deciding: this.deciding,
      duration: dur,
      rank,
      kind: exitKind(rank, this.targetRank, this.count),
    });
  }

  private stopSpin(ev: WheelEvent[]) {
    this.angle = this.spinFrom + this.spinDist;
    const id = this.pointed();
    const victim = this.players.find((p) => p.participant.id === id)!;
    const rank = this.order[this.outs];
    this.outs++;
    victim.alive = false;
    victim.outNo = this.outs;
    victim.rank = rank;
    victim.kind = exitKind(rank, this.targetRank, this.count);
    victim.outAt = this.elapsed;
    this.victim = id;

    const alive = this.alive;
    const final = alive.length <= this.count;
    if (final) {
      alive.forEach((p, i) => {
        p.rank = this.targetRank + i;
        p.outAt = this.elapsed;
      });
      this.left = alive.map((p) => p.participant.id);
    }
    ev.push({
      type: 'stop',
      victim: id,
      rank,
      kind: victim.kind,
      outNo: victim.outNo,
      deciding: this.deciding,
      ...(final ? { left: this.left } : {}),
    });
    this.phase = 'reveal';
    this.phaseT = 0;
    this.phaseLen = final ? REVEAL_FINAL : REVEAL;
  }

  results(): GameResult[] {
    return rankedResults(
      this.players,
      (p) => p.outAt ?? this.elapsed,
      (p) =>
        p.outNo
          ? `${p.outNo}번째 ${p.kind === 'safe' ? '통과' : '탈락'}`
          : this.count > 1
            ? '끝까지 남음'
            : '마지막까지 남음',
    );
  }
}
