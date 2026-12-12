/**
 * Omok (gomoku) on a 15×15 board: black moves first, five or more in a row wins (an overline also wins), the board
 * filling up is a draw. Double-three is forbidden for both sides: a move may not make two open threes at once,
 * unless it also makes five.
 *
 * Open three = three stones that become a straight four (four in a row with both ends empty) with one more stone,
 * gapped threes included. The empty point that would complete the straight four is not itself checked for being
 * forbidden (the full renju recursion), which only differs in rare positions.
 *
 * Pure TS: no DOM, no timers, randomness only through an `Rng` argument.
 */
import type { Rng } from '../../utils/random';

export const SIZE = 15;
export const CELLS = SIZE * SIZE;

/** 0 empty, 1 black, 2 white */
export type Cell = 0 | 1 | 2;
export type Stone = 1 | 2;

export interface OmokState {
  /** Row-major, index = row * SIZE + col */
  cells: readonly Cell[];
  /** Placed points in order; black played the even ones */
  moves: readonly number[];
  /** Set when a move made five or more: the stones of that row, from one end to the other */
  winner: { stone: Stone; line: number[] } | null;
  /** The board filled up (or the side to move has no legal point left) */
  draw: boolean;
}

export type Forbidden = 'occupied' | 'double-three';

const DIRS: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export const rowOf = (i: number) => Math.floor(i / SIZE);
export const colOf = (i: number) => i % SIZE;
export const at = (row: number, col: number) => row * SIZE + col;
const inside = (r: number, c: number) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

export const other = (s: Stone): Stone => (s === 1 ? 2 : 1);

export function newGame(): OmokState {
  return { cells: new Array<Cell>(CELLS).fill(0), moves: [], winner: null, draw: false };
}

/** Whose stone goes down next */
export function toMove(state: OmokState): Stone {
  return state.moves.length % 2 === 0 ? 1 : 2;
}

export const isOver = (state: OmokState) => state.winner !== null || state.draw;

/** Cell at (r, c), or -1 outside the board (a wall blocks like an enemy stone) */
function cellAt(cells: readonly Cell[], r: number, c: number): number {
  return inside(r, c) ? cells[at(r, c)] : -1;
}

/** Same-color stones in a row through `i` (counting `i`) along one direction, as the run's two ends */
function runThrough(cells: readonly Cell[], i: number, stone: Stone, dr: number, dc: number): [number, number] {
  const r = rowOf(i);
  const c = colOf(i);
  let back = 0;
  while (cellAt(cells, r - dr * (back + 1), c - dc * (back + 1)) === stone) back++;
  let fwd = 0;
  while (cellAt(cells, r + dr * (fwd + 1), c + dc * (fwd + 1)) === stone) fwd++;
  return [back, fwd];
}

/** The five-or-more row a stone at `i` makes (stone assumed at `i`), or null */
export function winLine(cells: readonly Cell[], i: number, stone: Stone): number[] | null {
  const r = rowOf(i);
  const c = colOf(i);
  for (const [dr, dc] of DIRS) {
    const [back, fwd] = runThrough(cells, i, stone, dr, dc);
    if (back + fwd + 1 >= 5) {
      const line: number[] = [];
      for (let k = -back; k <= fwd; k++) line.push(at(r + dr * k, c + dc * k));
      return line;
    }
  }
  return null;
}

/** Copy with `stone` at `i` */
function withStone(cells: readonly Cell[], i: number, stone: Cell): Cell[] {
  const next = cells.slice();
  next[i] = stone;
  return next;
}

/** Would a stone at `i` (already placed in `cells`) make five in direction (dr, dc)? */
function fiveInDir(cells: readonly Cell[], i: number, stone: Stone, dr: number, dc: number): boolean {
  const [back, fwd] = runThrough(cells, i, stone, dr, dc);
  return back + fwd + 1 >= 5;
}

/**
 * Does the stone at `i` (already in `cells`) make a straight four in direction (dr, dc): exactly four in a row
 * through `i` with an empty point at both ends?
 */
function straightFourInDir(cells: readonly Cell[], i: number, stone: Stone, dr: number, dc: number): boolean {
  const [back, fwd] = runThrough(cells, i, stone, dr, dc);
  if (back + fwd + 1 !== 4) return false;
  const r = rowOf(i);
  const c = colOf(i);
  return (
    cellAt(cells, r - dr * (back + 1), c - dc * (back + 1)) === 0 &&
    cellAt(cells, r + dr * (fwd + 1), c + dc * (fwd + 1)) === 0
  );
}

/** Points along (dr, dc) within 4 of `i`, both ways, that are empty */
function emptyNeighbors(cells: readonly Cell[], i: number, dr: number, dc: number): number[] {
  const out: number[] = [];
  const r = rowOf(i);
  const c = colOf(i);
  for (let k = -4; k <= 4; k++) {
    if (k === 0) continue;
    if (cellAt(cells, r + dr * k, c + dc * k) === 0) out.push(at(r + dr * k, c + dc * k));
  }
  return out;
}

/** Is the stone at `i` (already in `cells`) part of a four in this direction: one more stone makes five? */
function fourInDir(cells: Cell[], i: number, stone: Stone, dr: number, dc: number): boolean {
  return emptyNeighbors(cells, i, dr, dc).some((q) => tryAt(cells, q, stone, () => fiveInDir(cells, i, stone, dr, dc)));
}

/** Runs `test` with `stone` put at `q` for the moment (the scratch copy is restored after) */
function tryAt(cells: Cell[], q: number, stone: Stone, test: () => boolean): boolean {
  cells[q] = stone;
  const ok = test();
  cells[q] = 0;
  return ok;
}

/**
 * Does the stone at `i` (already in `cells`) make an open three in this direction: one more stone on the line
 * gives a straight four through `i`? A direction that already holds a four is a four, not a three.
 */
function openThreeInDir(cells: Cell[], i: number, stone: Stone, dr: number, dc: number): boolean {
  if (fiveInDir(cells, i, stone, dr, dc) || fourInDir(cells, i, stone, dr, dc)) return false;
  return emptyNeighbors(cells, i, dr, dc).some((q) =>
    tryAt(cells, q, stone, () => straightFourInDir(cells, i, stone, dr, dc)),
  );
}

/** Number of open threes a stone at `i` would make */
export function openThreesAt(cells: readonly Cell[], i: number, stone: Stone): number {
  const next = withStone(cells, i, stone);
  let n = 0;
  for (const [dr, dc] of DIRS) if (openThreeInDir(next, i, stone, dr, dc)) n++;
  return n;
}

/** Why `stone` may not go at `i`, or null when it may */
export function forbiddenReason(cells: readonly Cell[], i: number, stone: Stone): Forbidden | null {
  if (cells[i] !== 0) return 'occupied';
  const next = withStone(cells, i, stone);
  if (winLine(next, i, stone)) return null;
  let threes = 0;
  for (const [dr, dc] of DIRS) {
    if (openThreeInDir(next, i, stone, dr, dc) && ++threes >= 2) return 'double-three';
  }
  return null;
}

export const isLegal = (cells: readonly Cell[], i: number, stone: Stone) => forbiddenReason(cells, i, stone) === null;

/** Empty points where `stone` may not go (double-three) */
export function forbiddenPoints(cells: readonly Cell[], stone: Stone): number[] {
  const out: number[] = [];
  for (let i = 0; i < CELLS; i++) if (forbiddenReason(cells, i, stone) === 'double-three') out.push(i);
  return out;
}

export function legalMoves(state: OmokState): number[] {
  if (isOver(state)) return [];
  const stone = toMove(state);
  const out: number[] = [];
  for (let i = 0; i < CELLS; i++) if (isLegal(state.cells, i, stone)) out.push(i);
  return out;
}

/** Empty points where `stone` would make five (always legal) */
export function winningPoints(cells: readonly Cell[], stone: Stone): number[] {
  const out: number[] = [];
  for (let i = 0; i < CELLS; i++) {
    if (cells[i] === 0 && winLine(withStone(cells, i, stone), i, stone)) out.push(i);
  }
  return out;
}

/** The side to move faces a five next move: the opponent has a four on the board */
export function threatened(state: OmokState): boolean {
  if (isOver(state)) return false;
  return winningPoints(state.cells, other(toMove(state))).length > 0;
}

/** Places the side to move's stone at `i`. Throws on an illegal point or a finished game. */
export function place(state: OmokState, i: number): OmokState {
  if (isOver(state)) throw new Error('game over');
  const stone = toMove(state);
  const why = forbiddenReason(state.cells, i, stone);
  if (why) throw new Error(`illegal move ${i}: ${why}`);
  const cells = withStone(state.cells, i, stone);
  const moves = [...state.moves, i];
  const line = winLine(cells, i, stone);
  if (line) return { cells, moves, winner: { stone, line }, draw: false };
  const next: OmokState = { cells, moves, winner: null, draw: false };
  // Full board, or nowhere legal left for the next side (every empty point a double-three): nobody can win
  return legalMoves(next).length === 0 ? { ...next, draw: true } : next;
}

/** A random legal point (the move a timed-out player makes) */
export function randomMove(state: OmokState, rng: Rng): number {
  const moves = legalMoves(state);
  if (!moves.length) throw new Error('no legal move');
  return moves[Math.min(moves.length - 1, Math.floor(rng() * moves.length))];
}

/** Would a `stone` at `i` make a straight four (open four) in any direction? */
function makesStraightFour(cells: readonly Cell[], i: number, stone: Stone): boolean {
  if (cells[i] !== 0) return false;
  const next = withStone(cells, i, stone);
  return DIRS.some(([dr, dc]) => straightFourInDir(next, i, stone, dr, dc));
}

const RUN_SCORE: Record<number, [number, number, number]> = {
  // [no open end, one open end, two open ends]
  1: [0, 1, 10],
  2: [0, 10, 100],
  3: [0, 100, 1000],
  4: [0, 1000, 10000],
};

/** How good a `stone` at `i` is for its row shapes: longer, more open runs score higher */
function shapeScore(cells: readonly Cell[], i: number, stone: Stone): number {
  const r = rowOf(i);
  const c = colOf(i);
  let total = 0;
  for (const [dr, dc] of DIRS) {
    const [back, fwd] = runThrough(cells, i, stone, dr, dc);
    const len = back + fwd + 1;
    if (len >= 5) return 100000;
    const open =
      (cellAt(cells, r - dr * (back + 1), c - dc * (back + 1)) === 0 ? 1 : 0) +
      (cellAt(cells, r + dr * (fwd + 1), c + dc * (fwd + 1)) === 0 ? 1 : 0);
    total += RUN_SCORE[len][open];
  }
  return total;
}

/** Empty points within two of a stone (the whole board's center when empty) */
function nearPoints(cells: readonly Cell[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < CELLS; i++) {
    if (cells[i] !== 0) continue;
    const r = rowOf(i);
    const c = colOf(i);
    let near = false;
    for (let dr = -2; dr <= 2 && !near; dr++) {
      for (let dc = -2; dc <= 2 && !near; dc++) if (cellAt(cells, r + dr, c + dc) > 0) near = true;
    }
    if (near) out.push(i);
  }
  return out.length ? out : [at(7, 7)];
}

function pick(points: number[], rng: Rng): number {
  return points[Math.min(points.length - 1, Math.floor(rng() * points.length))];
}

/** The state before the last move (the same state when no move was made); a finished game is open again */
export function undo(state: OmokState): OmokState {
  if (!state.moves.length) return state;
  const last = state.moves[state.moves.length - 1];
  const cells = state.cells.slice();
  if (last >= 0) cells[last] = 0;
  // place() refuses moves after the end, so the state before any move was still open
  return { cells, moves: state.moves.slice(0, -1), winner: null, draw: false };
}

/**
 * The computer's move for the side to move, never a forbidden point. `level` is the lobby's 컴퓨터 난이도:
 * 1 쉬움 (`easyMove`), 2 보통 (`normalMove`), 3 어려움 (`hardMove`); any other value plays 보통.
 */
export function computerMove(state: OmokState, rng: Rng, level = 2): number {
  if (level === 1) return easyMove(state, rng);
  if (level === 3) return hardMove(state, rng);
  return normalMove(state, rng);
}

/** The best point for the side to move (the hard level's choice without randomness), never a forbidden point */
export function hintMove(state: OmokState): number {
  return hardMove(state, () => 0);
}

/** Own shapes plus most of the opponent's (blocking), pulled a little toward the center */
function shapeValue(cells: readonly Cell[], p: number, stone: Stone): number {
  const opp = other(stone);
  return (
    shapeScore(withStone(cells, p, stone), p, stone) +
    0.8 * shapeScore(withStone(cells, p, opp), p, opp) -
    (Math.abs(rowOf(p) - 7) + Math.abs(colOf(p) - 7)) * 0.5
  );
}

/**
 * Easy: makes five and blocks the opponent's five, but answers an open three only half the time; otherwise a
 * weighted pick (5:4:3:2:1) among the five best shape values, so it also misses good shapes of its own.
 */
function easyMove(state: OmokState, rng: Rng): number {
  const stone = toMove(state);
  const opp = other(stone);
  const cells = state.cells;
  const legal = new Set(legalMoves(state));
  if (!legal.size) throw new Error('no legal move');
  const legalOf = (points: number[]) => points.filter((p) => legal.has(p));

  const win = legalOf(winningPoints(cells, stone));
  if (win.length) return pick(win, rng);
  const block = legalOf(winningPoints(cells, opp));
  if (block.length) return pick(block, rng);

  const candidates = legalOf(nearPoints(cells));
  const pool = candidates.length ? candidates : [...legal];
  if (rng() < 0.5) {
    const blockFour = pool.filter((p) => makesStraightFour(cells, p, opp));
    if (blockFour.length) return best(blockFour, (p) => shapeScore(withStone(cells, p, stone), p, stone), rng);
  }
  const top = pool
    .map((p) => ({ p, v: shapeValue(cells, p, stone) }))
    .sort((a, b) => b.v - a.v)
    .slice(0, 5);
  let x = rng() * ((top.length * (top.length + 1)) / 2);
  for (let k = 0; k < top.length; k++) {
    x -= top.length - k;
    if (x < 0) return top[k].p;
  }
  return top[0].p;
}

/**
 * Normal: make five, block the opponent's five, make an open four, block the opponent's open four (which also
 * answers an open three), else the best shape value (a little noise so games differ). Beatable on purpose: it looks
 * one move ahead only.
 */
function normalMove(state: OmokState, rng: Rng): number {
  const stone = toMove(state);
  const opp = other(stone);
  const cells = state.cells;
  const legal = new Set(legalMoves(state));
  if (!legal.size) throw new Error('no legal move');
  const legalOf = (points: number[]) => points.filter((p) => legal.has(p));

  const win = legalOf(winningPoints(cells, stone));
  if (win.length) return pick(win, rng);
  const block = legalOf(winningPoints(cells, opp));
  if (block.length) return pick(block, rng);

  const candidates = legalOf(nearPoints(cells));
  const pool = candidates.length ? candidates : [...legal];
  const openFour = pool.filter((p) => makesStraightFour(cells, p, stone));
  if (openFour.length) return pick(openFour, rng);
  const blockFour = pool.filter((p) => makesStraightFour(cells, p, opp));
  if (blockFour.length) {
    // Several blocking points (both ends of an open three): the one that also helps us most
    return best(blockFour, (p) => shapeScore(withStone(cells, p, stone), p, stone), rng);
  }
  return best(pool, (p) => shapeValue(cells, p, stone), rng);
}

function best(points: number[], score: (p: number) => number, rng: Rng): number {
  let top = -Infinity;
  let bests: number[] = [];
  for (const p of points) {
    const s = score(p) * (1 + rng() * 0.15);
    if (s > top + 1e-9) {
      top = s;
      bests = [p];
    } else if (Math.abs(s - top) <= 1e-9) bests.push(p);
  }
  return pick(bests, rng);
}

// ---- Hard level: threat search on a scratch board ----

/** Stones of one color in a five-point window with no enemy stone → that color's window value */
const WINDOW_VALUE = [0, 1, 10, 100, 1000, 1_000_000];

/** Every run of five points on the board: `WINDOWS[w * 5 + k]`, its direction index, and the windows of each point */
const { WINDOWS, WINDOW_DIR, CELL_WINDOWS } = (() => {
  const points: number[] = [];
  const dir: number[] = [];
  const byCell: number[][] = Array.from({ length: CELLS }, () => []);
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      DIRS.forEach(([dr, dc], d) => {
        if (!inside(r + dr * 4, c + dc * 4)) return;
        const w = dir.length;
        dir.push(d);
        for (let k = 0; k < 5; k++) {
          const p = at(r + dr * k, c + dc * k);
          points.push(p);
          byCell[p].push(w);
        }
      });
    }
  }
  return { WINDOWS: points, WINDOW_DIR: dir, CELL_WINDOWS: byCell };
})();
const WINDOW_COUNT = WINDOW_DIR.length;
const ALL_WINDOWS = Array.from({ length: WINDOW_COUNT }, (_, w) => w);

/** Fours in a row the hard level looks ahead in a victory-by-fours search */
const VCF_DEPTH = 10;
/**
 * Work units per hard move (a placement is 1, a whole-board scan 10, a forbidden-point test 4). This cap, not a
 * clock, keeps a move under ~200 ms on a phone; the search shares it out and settles for what it found.
 */
const HARD_WORK = 60_000;

/**
 * Scratch board with per-window stone counts, so a placement, a five or four lookup and the position value are a
 * few window reads instead of line walks.
 */
class Search {
  readonly cells: Cell[];
  /** count[stone][window]: stones of that color in the window (index 0 unused) */
  private readonly count: [Int8Array, Int8Array, Int8Array];
  /** score[stone]: sum of WINDOW_VALUE over the windows that color can still fill */
  readonly score = [0, 0, 0];
  work = 0;
  limit: number;
  private readonly seen = new Int32Array(CELLS);
  private mark = 0;

  constructor(cells: readonly Cell[], limit: number) {
    this.cells = cells.slice();
    this.limit = limit;
    this.count = [new Int8Array(0), new Int8Array(WINDOW_COUNT), new Int8Array(WINDOW_COUNT)];
    for (let w = 0; w < WINDOW_COUNT; w++) {
      for (let k = 0; k < 5; k++) {
        const v = this.cells[WINDOWS[w * 5 + k]];
        if (v) this.count[v][w]++;
      }
      for (const s of [1, 2] as const) {
        if (this.count[other(s)][w] === 0) this.score[s] += WINDOW_VALUE[this.count[s][w]];
      }
    }
  }

  get spent(): boolean {
    return this.work >= this.limit;
  }

  put(p: number, s: Stone): void {
    this.work++;
    this.cells[p] = s;
    const o = other(s);
    const mine = this.count[s];
    const theirs = this.count[o];
    for (const w of CELL_WINDOWS[p]) {
      const n = mine[w];
      if (theirs[w] === 0) this.score[s] += WINDOW_VALUE[n + 1] - WINDOW_VALUE[n];
      else if (n === 0) this.score[o] -= WINDOW_VALUE[theirs[w]];
      mine[w] = n + 1;
    }
  }

  take(p: number): void {
    const s = this.cells[p] as Stone;
    this.cells[p] = 0;
    const o = other(s);
    const mine = this.count[s];
    const theirs = this.count[o];
    for (const w of CELL_WINDOWS[p]) {
      const n = --mine[w];
      if (theirs[w] === 0) this.score[s] -= WINDOW_VALUE[n + 1] - WINDOW_VALUE[n];
      else if (n === 0) this.score[o] += WINDOW_VALUE[theirs[w]];
    }
  }

  /** Change in (own − opponent) window value if `s` went at the empty point `p` */
  gain(p: number, s: Stone): number {
    const mine = this.count[s];
    const theirs = this.count[other(s)];
    let g = 0;
    for (const w of CELL_WINDOWS[p]) {
      const n = mine[w];
      if (theirs[w] === 0) g += WINDOW_VALUE[n + 1] - WINDOW_VALUE[n];
      else if (n === 0) g += WINDOW_VALUE[theirs[w]];
    }
    return g;
  }

  /** Empty points of windows holding `n` stones of `s` and none of the other color (`through`: only its windows) */
  private emptiesOf(s: Stone, n: number, through: number): number[] {
    const windows = through < 0 ? ALL_WINDOWS : CELL_WINDOWS[through];
    this.work += through < 0 ? 10 : 1;
    const mine = this.count[s];
    const theirs = this.count[other(s)];
    const mark = ++this.mark;
    const out: number[] = [];
    for (const w of windows) {
      if (mine[w] !== n || theirs[w] !== 0) continue;
      for (let k = w * 5; k < w * 5 + 5; k++) {
        const p = WINDOWS[k];
        if (this.cells[p] === 0 && this.seen[p] !== mark) {
          this.seen[p] = mark;
          out.push(p);
        }
      }
    }
    return out;
  }

  /** Points where `s` makes five (on lines through `through` only, when given) */
  fivePoints(s: Stone, through = -1): number[] {
    return this.emptiesOf(s, 4, through);
  }

  /** Points where `s` makes a four (a five next move), best gain first */
  fourPoints(s: Stone): number[] {
    return this.byGain(this.emptiesOf(s, 3, -1), s);
  }

  /** Legal points where `s` makes a straight four: the opponent's open (or gapped) threes, seen from `s` */
  openFourPoints(s: Stone): number[] {
    return this.emptiesOf(s, 3, -1).filter((p) => {
      this.cells[p] = s;
      const open = DIRS.some(([dr, dc]) => straightFourInDir(this.cells, p, s, dr, dc));
      this.cells[p] = 0;
      return open && !this.forbidden(p, s);
    });
  }

  /** Same rule as `forbiddenReason` (double-three unless five), on the scratch board */
  forbidden(p: number, s: Stone): boolean {
    // An open three needs a window on its line already holding two own stones and no enemy one: skip the line walk
    // unless two directions have one
    const mine = this.count[s];
    const theirs = this.count[other(s)];
    let dirs = 0;
    for (const w of CELL_WINDOWS[p]) if (mine[w] >= 2 && theirs[w] === 0) dirs |= 1 << WINDOW_DIR[w];
    if ((dirs & (dirs - 1)) === 0) return false;
    this.work += 4;
    const cells = this.cells;
    cells[p] = s;
    let bad = false;
    if (!DIRS.some(([dr, dc]) => fiveInDir(cells, p, s, dr, dc))) {
      let threes = 0;
      for (const [dr, dc] of DIRS) {
        if (openThreeInDir(cells, p, s, dr, dc) && ++threes >= 2) {
          bad = true;
          break;
        }
      }
    }
    cells[p] = 0;
    return bad;
  }

  private byGain(points: number[], s: Stone): number[] {
    return points
      .map((p) => ({ p, g: this.gain(p, s) }))
      .sort((a, b) => b.g - a.g)
      .map((x) => x.p);
  }

  /** The `k` best legal points for `s` near the stones, by gain */
  ranked(s: Stone, k: number): number[] {
    this.work += 10;
    const out: number[] = [];
    for (const p of this.byGain(nearPoints(this.cells), s)) {
      if (out.length >= k) break;
      if (!this.forbidden(p, s)) out.push(p);
    }
    return out;
  }

  /**
   * Victory by continuous fours for `s` to move, up to `depth` fours within `budget` work: the moves in order (own
   * fours and the forced blocks between them), or null. Gives up (null) when the budget runs out.
   */
  vcf(s: Stone, depth: number, budget: number): number[] | null {
    const cap = this.limit;
    this.limit = Math.min(cap, this.work + budget);
    const line: number[] = [];
    // Deepening one four at a time finds the shortest win first and keeps one deep branch from eating the budget
    let found = false;
    for (let d = 1; d <= depth && !found && !this.spent; d++) found = this.vcfFrom(s, d, -1, line);
    this.limit = cap;
    return found ? line : null;
  }

  private vcfFrom(s: Stone, depth: number, lastBlock: number, line: number[]): boolean {
    if (this.spent) return false;
    const o = other(s);
    // A four of the defender (only its last block can have made one) must be blocked first, by a four of our own
    const forced = this.fivePoints(o, lastBlock);
    if (forced.length > 1) return false;
    for (const p of forced.length ? forced : this.fourPoints(s)) {
      if (this.forbidden(p, s)) continue;
      this.put(p, s);
      const fives = this.fivePoints(s, p);
      // Two fives, or a block the defender may not play (its double-three), win outright
      let won = fives.length >= 2 || (fives.length === 1 && this.forbidden(fives[0], o));
      if (!won && fives.length === 1 && depth > 1) {
        this.put(fives[0], o);
        won = this.vcfFrom(s, depth - 1, fives[0], line);
        this.take(fives[0]);
        if (won) line.unshift(fives[0]);
      }
      this.take(p);
      if (won) {
        line.unshift(p);
        return true;
      }
    }
    return false;
  }

  /** Is the side `o` threatening a win: an open three (straight-four point) or a victory by fours? */
  threatens(o: Stone, budget: number): boolean {
    return this.openFourPoints(o).length > 0 || this.vcf(o, VCF_DEPTH, budget) !== null;
  }

  /**
   * A move of `s` that makes an open (or gapped) three such that every block of it (the empty points of its line's
   * windows) still loses to a victory by fours: the move, or -1. Answers with a four of the defender's own are not
   * tried. Gives up (-1) when the budget runs out.
   */
  threeWin(s: Stone, budget: number): number {
    const cap = this.limit;
    this.limit = Math.min(cap, this.work + budget);
    const o = other(s);
    let found = -1;
    for (const p of this.byGain(this.emptiesOf(s, 2, -1), s).slice(0, 12)) {
      if (this.spent) break;
      if (this.forbidden(p, s)) continue;
      this.put(p, s);
      if (this.openFourPoints(s).length) {
        let all = true;
        for (const q of this.emptiesOf(s, 3, p)) {
          if (this.forbidden(q, o)) continue;
          this.put(q, o);
          const wins = this.vcf(s, VCF_DEPTH, budget / 8) !== null;
          this.take(q);
          if (!wins) {
            all = false;
            break;
          }
        }
        if (all && !this.spent) found = p;
      }
      this.take(p);
      if (found >= 0) break;
    }
    this.limit = cap;
    return found;
  }
}

/**
 * Hard: make five, block a five, win by continuous fours (up to VCF_DEPTH), stop the opponent's victory by fours and
 * its open or gapped threes, else a two-move look-ahead over the best few points by window value. Work is capped
 * (HARD_WORK); a search that runs out counts as finding nothing.
 */
function hardMove(state: OmokState, rng: Rng): number {
  if (isOver(state)) throw new Error('no legal move');
  const s = toMove(state);
  const o = other(s);
  const b = new Search(state.cells, HARD_WORK);

  const win = b.fivePoints(s);
  if (win.length) return win[0];
  const fives = b.fivePoints(o);
  if (fives.length) {
    const blocks = fives.filter((p) => !b.forbidden(p, s));
    if (blocks.length) return bestByGain(b, blocks, s);
    return b.ranked(s, 1)[0] ?? randomMove(state, rng);
  }

  const mine = b.vcf(s, VCF_DEPTH, HARD_WORK * 0.3);
  if (mine) return mine[0];

  const theirs = b.vcf(o, VCF_DEPTH, HARD_WORK * 0.1);
  const threes = b.openFourPoints(o);
  if (theirs || threes.length) {
    const defense = defend(b, s, [...(theirs ?? []), ...threes]);
    if (defense >= 0) return defense;
  }
  const attack = b.threeWin(s, HARD_WORK * 0.2);
  if (attack >= 0) return attack;
  return lookAhead(b, s, b.ranked(s, 10), rng) ?? randomMove(state, rng);
}

function bestByGain(b: Search, points: number[], s: Stone): number {
  let top = points[0];
  for (const p of points) if (b.gain(p, s) > b.gain(top, s)) top = p;
  return top;
}

/**
 * Answers the opponent's threat: the points of its winning line and threes first, then the best points by gain;
 * keeps those after which the opponent has neither an open three nor a victory by fours (a four of ours is followed
 * by its forced block before checking) and picks among them by look-ahead. -1 when none holds.
 */
function defend(b: Search, s: Stone, urgent: number[]): number {
  const o = other(s);
  const tried = new Set<number>();
  const safe: number[] = [];
  for (const p of [...urgent, ...b.ranked(s, 12)]) {
    if (tried.has(p) || b.cells[p] !== 0 || b.forbidden(p, s)) continue;
    tried.add(p);
    if (b.spent && safe.length) break;
    b.put(p, s);
    const ours = b.fivePoints(s, p);
    let ok: boolean;
    if (ours.length === 1 && !b.forbidden(ours[0], o)) {
      b.put(ours[0], o);
      ok = !b.threatens(o, 1500);
      b.take(ours[0]);
    } else ok = ours.length >= 2 || !b.threatens(o, 1500);
    b.take(p);
    if (ok) safe.push(p);
  }
  if (!safe.length) return urgent.find((p) => b.cells[p] === 0 && !b.forbidden(p, s)) ?? -1;
  return lookAhead(b, s, safe, () => 0) ?? safe[0];
}

/**
 * Two moves deep over `candidates`: each of our points against the opponent's best eight replies (or its forced
 * block when our point makes a four), valued as own minus twice the opponent's window value (defense weighs more:
 * measured stronger against the normal level). Picks at random among the near-best, preferring one that leaves the
 * opponent neither a victory by fours nor a winning three. Null with no candidate.
 */
function lookAhead(b: Search, s: Stone, candidates: number[], rng: Rng): number | null {
  const o = other(s);
  const scored: { p: number; v: number }[] = [];
  for (const m of candidates) {
    if (b.spent && scored.length) break;
    b.put(m, s);
    const fives = b.fivePoints(s, m);
    let v = Infinity;
    if (fives.length < 2 && !(fives.length === 1 && b.forbidden(fives[0], o))) {
      for (const r of fives.length ? fives : b.ranked(o, 8)) {
        b.put(r, o);
        v = Math.min(v, b.score[s] - 2 * b.score[o]);
        b.take(r);
      }
    }
    b.take(m);
    scored.push({ p: m, v });
  }
  if (!scored.length) return null;
  scored.sort((x, y) => (x.v === y.v ? 0 : y.v > x.v ? 1 : -1));
  const top = scored[0].v;
  const near = scored.filter((x) => (top === Infinity ? x.v === top : x.v >= top - Math.max(5, Math.abs(top) * 0.03)));
  const first = Math.min(near.length - 1, Math.floor(rng() * near.length));
  const order = [near[first], ...scored.filter((x) => x !== near[first])].slice(0, 3);
  for (const { p } of order) {
    b.put(p, s);
    const lost = b.vcf(o, VCF_DEPTH, 1500) !== null || b.threeWin(o, 4000) >= 0;
    b.take(p);
    if (!lost) return p;
  }
  return order[0].p;
}
