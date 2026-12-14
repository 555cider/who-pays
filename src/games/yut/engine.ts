import { Participant, GameResult } from '../../types';
import { Rng, rand, shuffle } from '../../utils/random';
import { rankedResults } from '../shared/suspense';

/**
 * Yut race: every player has ONE piece on the traditional 29-station yut board.
 * Players throw 4 sticks in a shuffled order and move; 윷·모 and captures give another
 * throw, a captured piece goes back home. Finish order is the ranking; when one piece is
 * left it takes the last rank. Pure TS — time only flows through update(dt), randomness
 * only through the injected rng — so it runs headless and replays with seeded().
 *
 * Stations
 *   0          참먹이 (start/finish corner, bottom-right)
 *   1..19      outer path, counter-clockwise: 5 = 모 (top-right), 10 = 뒷모 (top-left), 15 = 찌모
 *   20, 21     모 → 방 diagonal
 *   22         방 (centre)
 *   23, 24     방 → 찌모 diagonal
 *   25, 26     뒷모 → 방 diagonal
 *   27, 28     방 → 참먹이 diagonal
 */

export const HOME = -1;
export const FINISHED = -2;
export const CENTER = 22;
export const STATION_COUNT = 29;
/** Total throw cap: remaining pieces are ranked by distance to finish */
export const MAX_THROWS = 400;

export type YutResult = 'backdo' | 'do' | 'gae' | 'geol' | 'yut' | 'mo';

export const RESULT_STEPS: Record<YutResult, number> = { backdo: -1, do: 1, gae: 2, geol: 3, yut: 4, mo: 5 };
export const RESULT_LABEL: Record<YutResult, string> = {
  backdo: '백도',
  do: '도',
  gae: '개',
  geol: '걸',
  yut: '윷',
  mo: '모',
};

/** Index of the marked stick (flat alone → 백도) */
export const MARKED_STICK = 0;

/** Phase lengths in game seconds at pace 1 */
const T_THROW = 0.4;
const T_REVEAL = 0.2;
const T_HOP = 0.12;
const T_REST = 0.12;
const T_STAY = 0.3;
const T_CAPTURE = 0.5;
const T_ARRIVE = 0.55;

/** Board point of each station in [0, 1] (outer square 0.1..0.9) */
export const STATION_XY: { x: number; y: number }[] = (() => {
  const lo = 0.1;
  const hi = 0.9;
  const s = (hi - lo) / 5;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 20; i++) {
    const side = Math.floor(i / 5);
    const k = i % 5;
    if (side === 0) pts.push({ x: hi, y: hi - k * s }); // right side going up
    else if (side === 1) pts.push({ x: hi - k * s, y: lo }); // top going left
    else if (side === 2) pts.push({ x: lo, y: lo + k * s }); // left going down
    else pts.push({ x: lo + k * s, y: hi }); // bottom going right
  }
  const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const c = { x: 0.5, y: 0.5 };
  pts[20] = lerp(pts[5], c, 1 / 3);
  pts[21] = lerp(pts[5], c, 2 / 3);
  pts[22] = c;
  pts[23] = lerp(c, pts[15], 1 / 3);
  pts[24] = lerp(c, pts[15], 2 / 3);
  pts[25] = lerp(pts[10], c, 1 / 3);
  pts[26] = lerp(pts[10], c, 2 / 3);
  pts[27] = lerp(c, pts[0], 1 / 3);
  pts[28] = lerp(c, pts[0], 2 / 3);
  return pts;
})();

/** Default one-step-back for a piece with no trail */
const PREV: number[] = (() => {
  const p: number[] = [];
  for (let i = 0; i < 20; i++) p[i] = i === 0 ? 19 : i - 1;
  p[20] = 5;
  p[21] = 20;
  p[22] = 21;
  p[23] = 22;
  p[24] = 23;
  p[25] = 10;
  p[26] = 25;
  p[27] = 22;
  p[28] = 27;
  return p;
})();

/**
 * Next station. `first` = the first step of a move: a piece that STOPPED on 모·뒷모·방
 * takes the diagonal. `prev` tells a piece passing through 방 which line it is on.
 */
export function nextStation(s: number, prev: number, first: boolean): number {
  if (s === HOME) return 1;
  if (first) {
    if (s === 5) return 20;
    if (s === 10) return 25;
    if (s === CENTER) return 27;
  }
  if (s === 0) return FINISHED;
  if (s >= 1 && s <= 19) return s === 19 ? 0 : s + 1;
  switch (s) {
    case 20:
      return 21;
    case 21:
      return CENTER;
    case CENTER:
      return prev === 21 ? 23 : 27;
    case 23:
      return 24;
    case 24:
      return 15;
    case 25:
      return 26;
    case 26:
      return CENTER;
    case 27:
      return 28;
    case 28:
      return 0;
  }
  return FINISHED;
}

/** Stations visited moving `steps` forward from `s` (ends early at FINISHED) */
export function forwardPath(s: number, steps: number): number[] {
  const out: number[] = [];
  let cur = s;
  let prev = HOME;
  for (let i = 0; i < steps; i++) {
    const nx = nextStation(cur, prev, i === 0);
    out.push(nx);
    if (nx === FINISHED) break;
    prev = cur;
    cur = nx;
  }
  return out;
}

/** Steps to finish if the piece moved straight on from `s` (shortcut taken when standing on one) */
export function distanceToFinish(s: number): number {
  if (s === FINISHED) return 0;
  const p = forwardPath(s, 64);
  return p.length;
}

export interface YutPiece {
  participant: Participant;
  /** Turn order (0 = throws first) */
  order: number;
  pos: number;
  /** Stations walked since leaving home (for 백도) */
  trail: number[];
  throws: number;
  captures: number;
  caught: number;
  rank?: number;
  finishedAt?: number;
  /** 1 = first to arrive */
  arriveNo?: number;
  /** Ranked by distance at the throw cap */
  judged?: boolean;
  /** Left over as the last piece on the board */
  leftover?: boolean;
  /** Station it was captured on, and when (for the fly-home animation) */
  knockFrom?: number;
  knockAt?: number;
}

export interface YutThrow {
  /** true = flat side up (배) */
  sticks: boolean[];
  result: YutResult;
  steps: number;
  /** throw number in the game (1-based) */
  no: number;
}

/** Pieces left on the board when the race ends: the 당첨 인원, at least 1 and fewer than the players */
export function yutLeftover(n: number, count: number): number {
  return Math.max(1, Math.min(Math.round(count) || 1, n - 1));
}

/**
 * The arrival that settles who holds the bet ranks `target` … `target+count-1` (0 with one player). The group's last
 * rank settles it, or for the last ones the arrival before them; never later than the race's own end (all but
 * `count` arrived), where the ones left are ranked by distance: with 3 players and 1·2등 that is the 1st arrival.
 */
export function yutDecidingArrival(n: number, target: number, count = 1): number {
  if (n <= 1) return 0;
  const k = yutLeftover(n, count);
  const t = Math.min(n, Math.max(1, Math.round(target)));
  const end = Math.min(n, t + k - 1);
  return Math.max(1, Math.min(end >= n ? t - 1 : end, n - k));
}

export type YutPhase = 'throw' | 'reveal' | 'move' | 'rest' | 'done';

export type YutEvent =
  | { type: 'turn'; id: string; bonus: boolean }
  | { type: 'throw'; id: string; result: YutResult; steps: number; sticks: boolean[]; no: number }
  | { type: 'stay'; id: string }
  | { type: 'hop'; id: string; station: number; index: number; total: number }
  | { type: 'capture'; by: string; victim: string; station: number }
  | { type: 'bonus'; id: string; reason: 'yut' | 'mo' | 'capture' }
  | { type: 'arrive'; id: string; rank: number; arriveNo: number }
  | { type: 'finish'; winner: string; timeout: boolean };

/** Roll 4 sticks (each flat with p = 0.5) */
export function throwSticks(rng: Rng): { sticks: boolean[]; result: YutResult } {
  const sticks = [0, 1, 2, 3].map(() => rng() < 0.5);
  const flats = sticks.filter(Boolean).length;
  let result: YutResult;
  if (flats === 0) result = 'mo';
  else if (flats === 4) result = 'yut';
  else if (flats === 3) result = 'geol';
  else if (flats === 2) result = 'gae';
  else result = sticks[MARKED_STICK] ? 'backdo' : 'do';
  return { sticks, result };
}

export class YutGame {
  public readonly pieces: YutPiece[];
  /** pieces in turn order */
  public readonly order: YutPiece[];
  public phase: YutPhase = 'throw';
  /** Phase progress in paced seconds */
  public phaseT = 0;
  public elapsed = 0;
  public throwsTotal = 0;
  public arrived = 0;
  public winner = '';
  public timedOut = false;
  public done = false;
  /** Index into `order` of the player throwing */
  public turn = 0;
  public current: YutThrow | null = null;
  /** Move in progress: start station and the stations to walk */
  public moveFrom = HOME;
  public path: number[] = [];
  public hopIdx = 0;
  /** Extra throw earned this turn */
  public bonus = false;
  /** Extra throws still owed to the current player (윷·모 and a capture each earn one) */
  private extraThrows = 0;
  /** Last turn was an extra throw (for the banner) */
  public bonusTurn = false;

  private restDur = T_REST;
  private finishSent = false;
  private started = false;
  private readonly rng: Rng;
  /** Pieces still on the board when the race ends (the 당첨 인원; 1 = the last one) */
  private readonly leftover: number;

  /** `leftover`: the race ends once all but that many have arrived; they are ranked by distance left */
  constructor(participants: Participant[], rng: Rng = rand, leftover = 1) {
    this.rng = rng;
    this.leftover = yutLeftover(participants.length, leftover);
    const shuffled = shuffle(participants, rng);
    this.order = shuffled.map((p, i) => ({
      participant: p,
      order: i,
      pos: HOME,
      trail: [],
      throws: 0,
      captures: 0,
      caught: 0,
    }));
    const byId = new Map(this.order.map((pc) => [pc.participant.id, pc]));
    this.pieces = participants.map((p) => byId.get(p.id)!);
    if (this.order.length <= 1) {
      // Nothing to race: the lone piece wins, the first update sends finish
      const only = this.order[0];
      if (only) {
        only.rank = 1;
        only.finishedAt = 0;
        this.winner = only.participant.id;
      }
      this.phase = 'done';
      this.done = true;
    } else {
      this.beginThrow();
    }
  }

  /** Same flag the other engines expose */
  get isFinished(): boolean {
    return this.done;
  }

  get currentPiece(): YutPiece | undefined {
    return this.order[this.turn];
  }

  get onBoard(): YutPiece[] {
    return this.order.filter((p) => p.rank === undefined);
  }

  /** Game speed: small games breathe, big ones hurry, and every game speeds up as it goes */
  get pace(): number {
    const n = this.order.length;
    const base = n <= 3 ? 0.9 : n <= 6 ? 1.2 : 1.55 + Math.min(0.25, (n - 7) * 0.05);
    const ramp = 1 + Math.min(0.6, this.throwsTotal / (7 * n));
    return base * ramp;
  }

  /** Length (paced seconds) of the current phase */
  get phaseDur(): number {
    switch (this.phase) {
      case 'throw':
        return T_THROW;
      case 'reveal':
        return T_REVEAL;
      case 'move':
        return T_HOP;
      case 'rest':
        return this.restDur;
      default:
        return Infinity;
    }
  }

  /** 0..1 progress of the current phase */
  get phaseP(): number {
    const d = this.phaseDur;
    return Number.isFinite(d) ? Math.min(1, this.phaseT / d) : 1;
  }

  update(dt: number): YutEvent[] {
    const ev: YutEvent[] = [];
    if (this.done) {
      if (!this.finishSent) {
        this.finishSent = true;
        ev.push({ type: 'finish', winner: this.winner, timeout: this.timedOut });
      }
      return ev;
    }
    if (!this.started) {
      this.started = true;
      ev.push({ type: 'turn', id: this.currentPiece!.participant.id, bonus: false });
    }
    this.elapsed += dt;
    this.phaseT += dt * this.pace;
    // a long frame may span several phases; each one runs in order
    let guard = 0;
    while (!this.done && this.phaseT >= this.phaseDur && guard++ < 64) {
      this.phaseT -= this.phaseDur;
      this.advance(ev);
    }
    return ev;
  }

  private beginThrow() {
    const pc = this.order[this.turn];
    const { sticks, result } = throwSticks(this.rng);
    this.throwsTotal++;
    pc.throws++;
    this.current = { sticks, result, steps: RESULT_STEPS[result], no: this.throwsTotal };
    this.phase = 'throw';
    this.path = [];
    this.hopIdx = 0;
    this.moveFrom = pc.pos;
    this.bonus = false;
  }

  private advance(ev: YutEvent[]) {
    const pc = this.order[this.turn];
    const id = pc.participant.id;
    switch (this.phase) {
      case 'throw': {
        const c = this.current!;
        ev.push({ type: 'throw', id, result: c.result, steps: c.steps, sticks: c.sticks, no: c.no });
        this.phase = 'reveal';
        return;
      }
      case 'reveal': {
        const c = this.current!;
        this.moveFrom = pc.pos;
        if (c.steps < 0) {
          if (pc.pos === HOME) {
            ev.push({ type: 'stay', id });
            this.toRest(T_STAY);
            return;
          }
          this.path = [this.stepBack(pc)];
        } else {
          this.path = forwardPath(pc.pos, c.steps);
        }
        this.hopIdx = 0;
        this.phase = 'move';
        return;
      }
      case 'move': {
        const st = this.path[this.hopIdx];
        if (this.current!.steps < 0) {
          // 백도: walk the trail back
          pc.trail.pop();
          if (!pc.trail.length) pc.trail.push(st);
        } else if (st !== FINISHED) {
          pc.trail.push(st);
        }
        pc.pos = st;
        ev.push({ type: 'hop', id, station: st, index: this.hopIdx, total: this.path.length });
        this.hopIdx++;
        if (this.hopIdx >= this.path.length) this.land(pc, ev);
        return;
      }
      case 'rest':
        this.nextTurn(ev);
        return;
    }
  }

  private stepBack(pc: YutPiece): number {
    if (pc.trail.length >= 2) return pc.trail[pc.trail.length - 2];
    return PREV[pc.pos];
  }

  private land(pc: YutPiece, ev: YutEvent[]) {
    const id = pc.participant.id;
    if (pc.pos === FINISHED) {
      this.arrived++;
      pc.arriveNo = this.arrived;
      pc.rank = this.arrived;
      pc.finishedAt = this.elapsed;
      pc.trail = [];
      ev.push({ type: 'arrive', id, rank: pc.rank, arriveNo: pc.arriveNo });
      const left = this.onBoard;
      if (left.length === this.leftover) {
        // the ones left take the last ranks, nearer the finish first (ties: earlier in turn order)
        left
          .sort((a, b) => distanceToFinish(a.pos) - distanceToFinish(b.pos) || a.order - b.order)
          .forEach((p, i) => {
            p.rank = this.arrived + i + 1;
            p.leftover = true;
            p.finishedAt = this.elapsed;
          });
        this.end(ev, false);
        return;
      }
      this.toRest(T_ARRIVE);
      return;
    }
    let captured = false;
    for (const o of this.order) {
      if (o === pc || o.rank !== undefined || o.pos !== pc.pos) continue;
      o.knockFrom = o.pos;
      o.knockAt = this.elapsed;
      o.pos = HOME;
      o.trail = [];
      o.caught++;
      pc.captures++;
      captured = true;
      ev.push({ type: 'capture', by: id, victim: o.participant.id, station: pc.pos });
    }
    const r = this.current!.result;
    if (r === 'yut' || r === 'mo') {
      this.extraThrows++;
      ev.push({ type: 'bonus', id, reason: r });
    }
    if (captured) {
      this.extraThrows++;
      ev.push({ type: 'bonus', id, reason: 'capture' });
    }
    this.bonus = this.extraThrows > 0;
    this.toRest(captured ? T_CAPTURE : T_REST);
  }

  private toRest(d: number) {
    this.restDur = d;
    this.phase = 'rest';
  }

  private nextTurn(ev: YutEvent[]) {
    if (this.throwsTotal >= MAX_THROWS) {
      this.judge(ev);
      return;
    }
    const pc = this.order[this.turn];
    const again = this.extraThrows > 0 && pc.rank === undefined;
    if (again) this.extraThrows--;
    else {
      this.extraThrows = 0;
      const n = this.order.length;
      for (let k = 1; k <= n; k++) {
        const i = (this.turn + k) % n;
        if (this.order[i].rank === undefined) {
          this.turn = i;
          break;
        }
      }
    }
    this.bonusTurn = again;
    this.beginThrow();
    ev.push({ type: 'turn', id: this.order[this.turn].participant.id, bonus: again });
  }

  /** Throw cap: pieces closer to the finish rank better (ties: earlier in turn order) */
  private judge(ev: YutEvent[]) {
    const left = this.onBoard.sort((a, b) => distanceToFinish(a.pos) - distanceToFinish(b.pos) || a.order - b.order);
    left.forEach((p, i) => {
      p.rank = this.arrived + i + 1;
      p.judged = true;
      p.finishedAt = this.elapsed;
    });
    this.end(ev, true);
  }

  private end(ev: YutEvent[], timeout: boolean) {
    this.timedOut = timeout;
    this.phase = 'done';
    this.done = true;
    this.finishSent = true;
    this.winner = this.order.find((p) => p.rank === 1)?.participant.id ?? '';
    ev.push({ type: 'finish', winner: this.winner, timeout });
  }

  results(): GameResult[] {
    return rankedResults(
      this.order,
      (p) => p.finishedAt ?? this.elapsed,
      (p) => {
        const left = distanceToFinish(p.pos);
        if (this.order.length === 1) return '혼자 출전';
        if (p.judged) return `판정 · ${left}칸 남음`;
        if (p.leftover) return `마지막 말 · ${left}칸 남음`;
        return `${p.throws}번 던져 도착${p.captures ? ` · ${p.captures}번 잡음` : ''}`;
      },
    );
  }
}
