import { Participant, GameResult } from '../../types';
import { resolveTargetRank } from '../../utils/rank';
import { Rng, rand, randInt, randRange, shuffle } from '../../utils/random';

/**
 * Ladder lottery (사다리 타기) engine. Pure TS, no DOM.
 * Ladder building and tracing first, then the game itself (createLadderGame, LadderShow).
 */

/** A horizontal rung joining rail `left` and rail `left + 1` at height `y` (0 = top, 1 = bottom). */
export interface Rung {
  left: number;
  y: number;
}

export interface Ladder {
  n: number;
  levels: number;
  /** Sorted by y ascending */
  rungs: Rung[];
}

/** A corner of a traced path: rail index + height. Consecutive points with equal y are a rung crossing. */
export interface PathPoint {
  col: number;
  y: number;
}

export interface TracedPath {
  start: number;
  end: number;
  points: PathPoint[];
}

/** Y range the rungs live in, leaving room above/below for the tokens */
const Y_TOP = 0.06;
const Y_SPAN = 0.88;

function levelCount(n: number): number {
  if (n <= 1) return 0;
  return Math.max(8, Math.min(12, n + 3));
}

/**
 * Random rungs: per level, each adjacent pair gets a rung with probability `density`
 * unless its left neighbour already has one on that level (so no rail is touched twice
 * at one height). Heights are jittered inside the level band. Every pair gets ≥ 1 rung.
 */
function generateLadder(n: number, density = 0.5, rng: Rng = rand, levels = levelCount(n)): Ladder {
  if (n <= 1) return { n: Math.max(0, n), levels, rungs: [] };

  for (let attempt = 0; attempt < 200; attempt++) {
    const grid = buildGrid(n, levels, density, rng);
    if (everyPairCovered(grid, n)) return gridToLadder(grid, n, levels, rng);
  }
  // Practically unreachable (each pair is empty with p ≈ 0.6^levels); fill the gaps deterministically.
  const grid = buildGrid(n, levels, density, rng);
  for (let pair = 0; pair < n - 1; pair++) {
    if (grid.some((row) => row[pair])) continue;
    const free = grid.findIndex((row) => !row[pair - 1] && !row[pair + 1]);
    const lv = free >= 0 ? free : 0;
    grid[lv][pair] = true;
    if (pair > 0) grid[lv][pair - 1] = false;
    if (pair < n - 2) grid[lv][pair + 1] = false;
  }
  return gridToLadder(grid, n, levels, rng);
}

function buildGrid(n: number, levels: number, density: number, rng: Rng): boolean[][] {
  const grid: boolean[][] = [];
  for (let lv = 0; lv < levels; lv++) {
    const row: boolean[] = new Array(n - 1).fill(false);
    // Random scan direction so neither edge is favoured by the "neighbour taken" rule
    const fromLeft = randInt(2, rng) === 0;
    for (let k = 0; k < n - 1; k++) {
      const pair = fromLeft ? k : n - 2 - k;
      const prev = fromLeft ? pair - 1 : pair + 1;
      if (row[prev]) continue;
      if (randRange(0, 1, rng) < density) row[pair] = true;
    }
    grid.push(row);
  }
  return grid;
}

function everyPairCovered(grid: boolean[][], n: number): boolean {
  for (let pair = 0; pair < n - 1; pair++) {
    if (!grid.some((row) => row[pair])) return false;
  }
  return true;
}

function gridToLadder(grid: boolean[][], n: number, levels: number, rng: Rng): Ladder {
  const rungs: Rung[] = [];
  grid.forEach((row, lv) => {
    row.forEach((on, pair) => {
      if (!on) return;
      const band = (lv + 0.5 + randRange(-0.3, 0.3, rng)) / levels;
      rungs.push({ left: pair, y: Y_TOP + band * Y_SPAN });
    });
  });
  rungs.sort((a, b) => a.y - b.y);
  return { n, levels, rungs };
}

/** Walk down from rail `start`, crossing every rung that touches the current rail. */
function tracePath(ladder: Ladder, start: number): TracedPath {
  let col = start;
  const points: PathPoint[] = [{ col, y: 0 }];
  for (const r of ladder.rungs) {
    if (r.left === col) {
      points.push({ col, y: r.y }, { col: col + 1, y: r.y });
      col += 1;
    } else if (r.left === col - 1) {
      points.push({ col, y: r.y }, { col: col - 1, y: r.y });
      col -= 1;
    }
  }
  points.push({ col, y: 1 });
  return { start, end: col, points };
}

/**
 * Everyone rides one ladder at once (사다리 타기). The rank cards under it are face up, the bet card
 * marked; the rungs stay hidden until a rider reaches them, so nobody can trace ahead, and every rung
 * crossed can swap who is heading for the bet card. All riders arrive together at the very end, which
 * is when the bet rank is decided.
 *
 * Fairness: the cards are a uniform shuffle independent of the ladder, so every rider gets every rank
 * with probability 1/N.
 *
 * Pure TS: rng injected, time flows only through update(dt), a single finish event.
 */

export interface LadderLane {
  participant: Participant;
  start: number;
  end: number;
  path: TracedPath;
}

export interface LadderGame {
  /** Riders on top of each rail, left to right */
  riders: Participant[];
  ladder: Ladder;
  /** Indexed by start rail */
  lanes: LadderLane[];
  /** Rank card under each rail */
  cards: number[];
  /** First bet rank, clamped to 1..n */
  target: number;
  /** Bet ranks from `target` on: that many bet cards (several winners) */
  count: number;
  /** Card columns of the bet cards, by rank */
  betSlots: number[];
  /** Start rails that land on the bet cards, by rank */
  payers: number[];
}

export function createLadderGame(
  participants: Participant[],
  targetRank = participants.length,
  rng: Rng = rand,
  targetCount = 1,
): LadderGame {
  const n = participants.length;
  const riders = shuffle(participants, rng);
  const cards = shuffle(
    Array.from({ length: n }, (_, i) => i + 1),
    rng,
  );
  const ladder = generateLadder(n, 0.5, rng);
  const lanes = riders.map((participant, start) => {
    const path = tracePath(ladder, start);
    return { participant, start, end: path.end, path };
  });
  const target = resolveTargetRank(Math.round(targetRank), n);
  const count = Math.max(1, Math.min(Math.round(targetCount) || 1, n - target + 1));
  const betSlots = Array.from({ length: count }, (_, i) => Math.max(0, cards.indexOf(target + i)));
  const payers = n ? betSlots.map((slot) => lanes.find((l) => l.end === slot)!.start) : [0];
  return { riders, ladder, lanes, cards, target, count, betSlots, payers };
}

/** Seconds (at 1×) for each part of the show */
export interface LadderPace {
  /** Ladder and cards on screen before the riders go */
  setup: number;
  /** Ride time by number of riders */
  ride: (riders: number) => number;
}

export const LADDER_PACE: LadderPace = {
  setup: 1.4,
  ride: (n) => Math.min(10, 6.5 + n * 0.3),
};

/** prefers-reduced-motion: riders arrive almost at once */
export const LADDER_REDUCED_PACE: LadderPace = {
  setup: 1.2,
  ride: () => 1.5,
};

/** Share of the ride time spent before the slow-motion stretch, and the ride progress reached by then */
const SLOW_FROM = 0.6;
const SLOW_AT = 0.8;

/** Ride progress 0..1 for a share `u` of the ride time: even pace, then slow motion into the cards */
function rideEase(u: number): number {
  const x = Math.min(1, Math.max(0, u));
  return x < SLOW_FROM ? (x / SLOW_FROM) * SLOW_AT : SLOW_AT + ((x - SLOW_FROM) / (1 - SLOW_FROM)) * (1 - SLOW_AT);
}

export type LadderStage = 'setup' | 'ride' | 'slow' | 'done';

export type LadderEvent =
  | { type: 'ride' }
  /** The last stretch starts (slow motion) */
  | { type: 'slow' }
  /** Everyone reached the cards; `payers` (start rails) take the bet ranks */
  | { type: 'land'; payers: number[] }
  | { type: 'finish' };

export class LadderShow {
  public t = 0;
  public stage: LadderStage = 'setup';
  public readonly rideAt: number;
  public readonly slowAt: number;
  public readonly endAt: number;
  private finished = false;

  constructor(
    public readonly game: LadderGame,
    pace: LadderPace = LADDER_PACE,
  ) {
    const n = game.riders.length;
    if (n <= 1) {
      this.rideAt = this.slowAt = this.endAt = 0;
      return;
    }
    this.rideAt = pace.setup;
    const ride = pace.ride(n);
    this.slowAt = this.rideAt + ride * SLOW_FROM;
    this.endAt = this.rideAt + ride;
  }

  update(dt: number): LadderEvent[] {
    const out: LadderEvent[] = [];
    if (this.finished) return out;
    const before = this.t;
    this.t += Math.max(0, dt);
    const passed = (at: number) => before < at && this.t >= at;
    const single = this.game.riders.length <= 1;
    if (!single && passed(this.rideAt)) {
      this.stage = 'ride';
      out.push({ type: 'ride' });
    }
    if (!single && passed(this.slowAt)) {
      this.stage = 'slow';
      out.push({ type: 'slow' });
    }
    if (this.t >= this.endAt) {
      if (!single) out.push({ type: 'land', payers: this.game.payers });
      this.stage = 'done';
      this.finished = true;
      out.push({ type: 'finish' });
    }
    return out;
  }

  get isFinished(): boolean {
    return this.finished;
  }

  /** Ride progress 0..1 (eased; 0 before the riders go) */
  get progress(): number {
    if (this.endAt <= this.rideAt) return this.finished ? 1 : 0;
    return rideEase((this.t - this.rideAt) / (this.endAt - this.rideAt));
  }

  /** Full ranking, 1 first */
  results(): GameResult[] {
    return [...this.game.lanes]
      .map((l) => ({
        rank: this.game.cards[l.end] ?? this.game.target,
        participant: l.participant,
        finishTime: this.endAt,
        recordLabel: `${l.end + 1}번 칸`,
      }))
      .sort((a, b) => a.rank - b.rank);
  }
}
