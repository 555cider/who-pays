/**
 * 4목 (Connect Four): a 7×6 board stood upright; teams take turns dropping a stone into a column, where it lands on
 * the lowest empty cell. Four in a row (across, up or diagonal) wins; a full board is a draw.
 * Pure state: no DOM, no timers. The screen owns the turn clock and passes `timeout` when it plays for a player.
 */
import { Rng, rand } from '../../utils/random';

export const COLS = 7;
export const ROWS = 6;
export const CONNECT = 4;

/** Team seat (0 or 1) */
export type Side = 0 | 1;

/** [column, row], row 0 at the bottom */
export type Cell = readonly [number, number];

export type LineKind = '가로' | '세로' | '대각선';

export interface FourMove {
  col: number;
  row: number;
  side: Side;
  /** The clock ran out and a random column was played for the player */
  timeout: boolean;
  /** Landed on a cell where the other side would have made four on its next move */
  blocked: boolean;
}

export interface FourState {
  /** Stones of each column, bottom to top */
  cols: readonly (readonly Side[])[];
  moves: readonly FourMove[];
  /** Side to move (the side that made the last move once the game is over) */
  turn: Side;
  winner: Side | null;
  /** The winning run (four or more, in order along the line), set with `winner` */
  line: readonly Cell[] | null;
  draw: boolean;
}

export const other = (side: Side): Side => (side === 0 ? 1 : 0);

export function newGame(first: Side = 0): FourState {
  return {
    cols: Array.from({ length: COLS }, () => []),
    moves: [],
    turn: first,
    winner: null,
    line: null,
    draw: false,
  };
}

export const isOver = (s: FourState): boolean => s.winner !== null || s.draw;

export function canDrop(s: FourState, col: number): boolean {
  return !isOver(s) && Number.isInteger(col) && col >= 0 && col < COLS && s.cols[col].length < ROWS;
}

/** Columns that still take a stone */
export function openColumns(s: FourState): number[] {
  return Array.from({ length: COLS }, (_, c) => c).filter((c) => canDrop(s, c));
}

/** Stone at a cell, or null when empty or off the board */
export function stoneAt(s: Pick<FourState, 'cols'>, col: number, row: number): Side | null {
  if (col < 0 || col >= COLS || row < 0) return null;
  return s.cols[col][row] ?? null;
}

const DIRS: readonly Cell[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/** The run through (col,row) of `side` stones that reaches four, assuming that cell holds `side`; null when none */
function runThrough(s: Pick<FourState, 'cols'>, col: number, row: number, side: Side): Cell[] | null {
  for (const [dc, dr] of DIRS) {
    const back: Cell[] = [];
    for (let k = 1; stoneAt(s, col - dc * k, row - dr * k) === side; k++) back.unshift([col - dc * k, row - dr * k]);
    const fwd: Cell[] = [];
    for (let k = 1; stoneAt(s, col + dc * k, row + dr * k) === side; k++) fwd.push([col + dc * k, row + dr * k]);
    const run: Cell[] = [...back, [col, row], ...fwd];
    if (run.length >= CONNECT) return run;
  }
  return null;
}

/** Columns where `side` would make four by dropping now (the cells the other side must block) */
export function winningColumns(s: FourState, side: Side): number[] {
  if (isOver(s)) return [];
  return openColumns(s).filter((c) => runThrough(s, c, s.cols[c].length, side) !== null);
}

/**
 * Drops the side-to-move's stone into `col`. Throws on a full or invalid column or a finished game; the screen
 * checks `canDrop` first.
 */
export function drop(s: FourState, col: number, opts: { timeout?: boolean } = {}): FourState {
  if (!canDrop(s, col)) throw new Error(`column ${col} does not take a stone`);
  const side = s.turn;
  const row = s.cols[col].length;
  const blocked = winningColumns(s, other(side)).includes(col);
  const cols = s.cols.map((stones, c) => (c === col ? [...stones, side] : stones));
  const line = runThrough({ cols }, col, row, side);
  const moves = [...s.moves, { col, row, side, timeout: !!opts.timeout, blocked }];
  if (line) return { cols, moves, turn: side, winner: side, line, draw: false };
  const full = cols.every((stones) => stones.length >= ROWS);
  return { cols, moves, turn: full ? side : other(side), winner: null, line: null, draw: full };
}

/** Takes back the last move (무르기): its side is to move again. A game with no moves comes back as is. */
export function undo(s: FourState): FourState {
  const last = s.moves[s.moves.length - 1];
  if (!last) return s;
  return {
    cols: s.cols.map((stones, c) => (c === last.col ? stones.slice(0, -1) : stones)),
    moves: s.moves.slice(0, -1),
    turn: last.side,
    winner: null,
    line: null,
    draw: false,
  };
}

export function lineKind(line: readonly Cell[]): LineKind {
  const [[c0, r0], [c1, r1]] = line;
  if (r0 === r1) return '가로';
  if (c0 === c1) return '세로';
  return '대각선';
}

/** "대각선 4목", "가로 5목" */
export function lineLabel(line: readonly Cell[]): string {
  return `${lineKind(line)} ${line.length}목`;
}

/** A uniformly random open column (the move played for a player whose clock ran out) */
export function randomColumn(s: FourState, rng: Rng = rand): number {
  const open = openColumns(s);
  if (!open.length) throw new Error('no open column');
  return open[Math.min(open.length - 1, Math.floor(rng() * open.length))];
}

/** Computer strength: 1 쉬움, 2 보통, 3 어려움 */
export type Level = 1 | 2 | 3;

/** Weight of each column for the computer's free choice: the middle connects in more directions */
const CENTER_WEIGHT = [1, 2, 3, 4, 3, 2, 1];

function weightedColumn(pool: readonly number[], rng: Rng): number {
  const total = pool.reduce((sum, c) => sum + CENTER_WEIGHT[c], 0);
  let r = rng() * total;
  for (const c of pool) {
    r -= CENTER_WEIGHT[c];
    if (r < 0) return c;
  }
  return pool[pool.length - 1];
}

/**
 * Whether the side to move in `s` (the opponent of the computer that just played) has a move that leaves it two
 * wins at once: two winning columns, or one whose block opens a win on the cell above. A win of the blocker's own
 * on that turn cancels it.
 */
function hasFork(s: FourState): boolean {
  const them = s.turn;
  return openColumns(s).some((m) => {
    const after = drop(s, m);
    if (isOver(after) || winningColumns(after, other(them)).length) return false;
    const wins = winningColumns(after, them);
    if (wins.length >= 2) return true;
    if (wins.length === 0) return false;
    const blocked = drop(after, wins[0]);
    return !isOver(blocked) && winningColumns(blocked, them).length > 0;
  });
}

/**
 * Computer move for the side to move.
 * - 쉬움: win now if it can, else block the other side's win, else a random column leaning to the middle.
 * - 보통: the same, but the random column skips columns that hand the other side a win on the cell above, then
 *   columns that let it set up two wins at once (`_XXX_` on the bottom row), when it has any other.
 * - 어려움: `hintMove`, an alpha-beta search.
 */
export function computerMove(s: FourState, rng: Rng = rand, level: Level = 2): number {
  const open = openColumns(s);
  if (!open.length) throw new Error('no open column');
  if (level >= 3) return hintMove(s);
  const me = s.turn;
  const win = winningColumns(s, me);
  if (win.length) return win[0];
  const block = winningColumns(s, other(me));
  if (block.length) return block[0];
  if (level <= 1) return weightedColumn(open, rng);
  const safe = open.filter((c) => winningColumns(drop(s, c), other(me)).length === 0);
  const pool = safe.length ? safe : open;
  const unforked = pool.filter((c) => !hasFork(drop(s, c)));
  return weightedColumn(unforked.length ? unforked : pool, rng);
}

/* ---- Search (어려움 and the hint): a mutable board, negamax with alpha-beta, iterative deepening ---- */

/** Deepest full-width search in plies */
const SEARCH_DEPTH = 8;
/**
 * Node budget per move, in place of a clock: a spent budget costs about 45 ms on a desktop CPU and a few times that
 * on a phone. Depth 8 usually finishes well inside it.
 */
const NODE_BUDGET = 60_000;
const WIN_SCORE = 1_000_000;
/** Middle columns first: they are the best moves most often, so alpha-beta cuts more */
const ORDER = [3, 2, 4, 1, 5, 0, 6];
const EMPTY = -1;

/** The 69 four-cell windows, as cell indices (col * ROWS + row) */
const WINDOWS: readonly (readonly number[])[] = (() => {
  const out: number[][] = [];
  for (let c = 0; c < COLS; c++)
    for (let r = 0; r < ROWS; r++)
      for (const [dc, dr] of DIRS) {
        const ec = c + dc * (CONNECT - 1);
        const er = r + dr * (CONNECT - 1);
        if (ec < 0 || ec >= COLS || er < 0 || er >= ROWS) continue;
        out.push(Array.from({ length: CONNECT }, (_, k) => (c + dc * k) * ROWS + (r + dr * k)));
      }
  return out;
})();

/** The windows through each cell */
const CELL_WINDOWS: readonly (readonly number[])[] = Array.from({ length: COLS * ROWS }, (_, i) =>
  WINDOWS.flatMap((w, k) => (w.includes(i) ? [k] : [])),
);

/** Window value for side 0 by stone counts (side 0 * 5 + side 1): open threes and twos, mixed windows count nothing */
const WINDOW_VALUE: readonly number[] = Array.from({ length: 25 }, (_, k) => {
  const [zero, one] = [Math.floor(k / 5), k % 5];
  const open = (n: number) => (n === 3 ? 8 : n === 2 ? 2 : 0);
  return one === 0 ? open(zero) : zero === 0 ? -open(one) : 0;
});
const CENTER_COL = 3;
const CENTER_STONE = 3;

class Search {
  readonly grid = new Int8Array(COLS * ROWS).fill(EMPTY);
  readonly height = new Int8Array(COLS);
  /** Stones of each side in each window */
  private readonly count = [new Int8Array(WINDOWS.length), new Int8Array(WINDOWS.length)];
  /** Board score for side 0, kept up to date stone by stone */
  private score = 0;
  nodes = 0;
  aborted = false;

  constructor(s: FourState) {
    s.cols.forEach((stones, c) => stones.forEach((side) => this.place(c, side)));
  }

  place(c: number, side: number): void {
    const i = c * ROWS + this.height[c]++;
    this.grid[i] = side;
    this.shift(i, side, 1);
  }

  unplace(c: number): void {
    const i = c * ROWS + --this.height[c];
    const side = this.grid[i];
    this.grid[i] = EMPTY;
    this.shift(i, side, -1);
  }

  private shift(i: number, side: number, by: number): void {
    const [zero, one] = this.count;
    const mine = this.count[side];
    for (const w of CELL_WINDOWS[i]) {
      this.score -= WINDOW_VALUE[zero[w] * 5 + one[w]];
      mine[w] += by;
      this.score += WINDOW_VALUE[zero[w] * 5 + one[w]];
    }
    if (Math.floor(i / ROWS) === CENTER_COL) this.score += (side === 0 ? CENTER_STONE : -CENTER_STONE) * by;
  }

  private at(c: number, r: number): number {
    return c < 0 || c >= COLS || r < 0 || r >= ROWS ? EMPTY : this.grid[c * ROWS + r];
  }

  /** Whether `side` makes four by dropping into `c` now */
  winsAt(c: number, side: number): boolean {
    const r = this.height[c];
    if (r >= ROWS) return false;
    for (const [dc, dr] of DIRS) {
      let n = 1;
      for (let k = 1; this.at(c - dc * k, r - dr * k) === side; k++) n++;
      for (let k = 1; this.at(c + dc * k, r + dr * k) === side; k++) n++;
      if (n >= CONNECT) return true;
    }
    return false;
  }

  /** Best score for `side` to move, searching `depth` plies; mates score higher the sooner they come */
  negamax(side: number, depth: number, alpha: number, beta: number, ply: number): number {
    if (++this.nodes > NODE_BUDGET) {
      this.aborted = true;
      return 0;
    }
    const opp = 1 - side;
    let moves = 0;
    for (const c of ORDER) {
      if (this.height[c] >= ROWS) continue;
      if (this.winsAt(c, side)) return WIN_SCORE - ply;
      moves++;
    }
    if (!moves) return 0;
    if (depth === 0) return side === 0 ? this.score : -this.score;
    // The other side's wins next move: two cannot both be blocked, one must be
    let forced = -1;
    for (const c of ORDER) {
      if (this.height[c] >= ROWS || !this.winsAt(c, opp)) continue;
      if (forced >= 0) return -(WIN_SCORE - ply - 1);
      forced = c;
    }
    let best = -Infinity;
    for (const c of forced >= 0 ? [forced] : ORDER) {
      if (this.height[c] >= ROWS) continue;
      this.place(c, side);
      const score = -this.negamax(opp, depth - 1, -beta, -alpha, ply + 1);
      this.unplace(c);
      if (this.aborted) return 0;
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best;
  }
}

/**
 * The best column for the side to move (the 훈수 and the 어려움 computer): wins now, blocks, else an alpha-beta
 * search up to `SEARCH_DEPTH` plies within `NODE_BUDGET` nodes, keeping the deepest search that finished.
 * Deterministic. Throws when no column is open.
 */
export function hintMove(s: FourState): number {
  const open = openColumns(s);
  if (!open.length) throw new Error('no open column');
  const me = s.turn;
  const win = winningColumns(s, me);
  if (win.length) return win[0];
  const block = winningColumns(s, other(me));
  if (block.length) return block[0];
  if (open.length === 1) return open[0];
  const search = new Search(s);
  let best = ORDER.find((c) => open.includes(c))!;
  for (let depth = 1; depth <= SEARCH_DEPTH; depth++) {
    // Last iteration's best first, then the middle out
    const order = [best, ...ORDER.filter((c) => c !== best && open.includes(c))];
    let alpha = -Infinity;
    let pick = best;
    for (const c of order) {
      search.place(c, me);
      const score = -search.negamax(other(me), depth - 1, -Infinity, -alpha, 1);
      search.unplace(c);
      if (search.aborted) break;
      if (score > alpha) {
        alpha = score;
        pick = c;
      }
    }
    if (search.aborted) break;
    best = pick;
    // A forced win or loss is settled: deeper search will not change it
    if (Math.abs(alpha) >= WIN_SCORE - SEARCH_DEPTH - 1) break;
  }
  return best;
}
