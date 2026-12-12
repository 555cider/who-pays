/**
 * Diamond game (Chinese checkers on a six-armed star). Pure TS: no DOM, no timers.
 *
 * Cells use axial hex coordinates (q, r) with s = -q - r; a piece steps to one of six neighbours or jumps over an
 * adjacent piece onto the empty cell right behind it, and may chain jumps. The first team to fill its target arm (the
 * arm opposite its home) ends the game; the others are ranked by how far their pieces still are from it. A game where
 * nobody arrives within `ROUND_LIMIT` rounds ends there and is ranked the same way.
 */

/** A target cell held by an opponent piece that never moved counts as filled once its owner has made this many moves */
export const STALL_MOVES = 20;
/** Rounds (moves per team) after which a game nobody has won ends by progress */
export const ROUND_LIMIT = 200;

export type Seat = 'bottom' | 'lowerleft' | 'upperleft' | 'top' | 'upperright' | 'lowerright';

/** Clockwise on screen, starting at the bottom */
export const SEAT_ORDER: readonly Seat[] = ['bottom', 'lowerleft', 'upperleft', 'top', 'upperright', 'lowerright'];

export const OPPOSITE: Record<Seat, Seat> = {
  bottom: 'top',
  top: 'bottom',
  lowerleft: 'upperright',
  upperright: 'lowerleft',
  upperleft: 'lowerright',
  lowerright: 'upperleft',
};

/** Home arm of each team by team count: 2 face each other, 3 skip every other arm, 4 take the two diagonal pairs */
export const SEATS_BY_COUNT: Record<number, readonly Seat[]> = {
  2: ['bottom', 'top'],
  3: ['bottom', 'upperleft', 'upperright'],
  4: ['lowerleft', 'upperleft', 'upperright', 'lowerright'],
  6: SEAT_ORDER,
};

const DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
];

export interface Board {
  /** Pieces per team: 6 (arm of 3 rows, 73 cells) or 10 (arm of 4 rows, 121 cells) */
  pieces: number;
  cells: { q: number; r: number }[];
  /** Neighbour cell id per direction of `DIRS`, -1 off the board */
  next: number[][];
  /** Arm a cell belongs to, null for the center hexagon */
  arm: (Seat | null)[];
  armCells: Record<Seat, number[]>;
  /** Cell id by "q,r" */
  id: Map<string, number>;
}

const boards = new Map<number, Board>();

export function makeBoard(pieces: number): Board {
  const cached = boards.get(pieces);
  if (cached) return cached;
  const n = pieces === 10 ? 4 : 3;
  const cells: { q: number; r: number }[] = [];
  for (let r = -2 * n; r <= 2 * n; r++) {
    for (let q = -2 * n; q <= 2 * n; q++) {
      const s = -q - r;
      const up = q >= -n && r >= -n && s >= -n;
      const down = q <= n && r <= n && s <= n;
      if (up || down) cells.push({ q, r });
    }
  }
  const id = new Map(cells.map((c, i) => [`${c.q},${c.r}`, i]));
  const next = cells.map((c) => DIRS.map(([dq, dr]) => id.get(`${c.q + dq},${c.r + dr}`) ?? -1));
  const arm = cells.map(({ q, r }): Seat | null => {
    const s = -q - r;
    if (r > n) return 'bottom';
    if (r < -n) return 'top';
    if (q < -n) return 'lowerleft';
    if (q > n) return 'upperright';
    if (s > n) return 'upperleft';
    if (s < -n) return 'lowerright';
    return null;
  });
  const armCells = Object.fromEntries(SEAT_ORDER.map((s) => [s, [] as number[]])) as Record<Seat, number[]>;
  arm.forEach((a, i) => a && armCells[a].push(i));
  const board = { pieces: n === 4 ? 10 : 6, cells, next, arm, armCells, id };
  boards.set(pieces, board);
  return board;
}

export function hexDistance(b: Board, a: number, c: number): number {
  const dq = b.cells[a].q - b.cells[c].q;
  const dr = b.cells[a].r - b.cells[c].r;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}

export interface MoveRecord {
  team: number;
  /** The team's own move number (0-based), so the view can tell which member made it */
  teamMove: number;
  piece: number;
  /** Cells visited, start first; two cells for a step */
  path: number[];
  /** Jumps in the move, 0 for a step */
  hops: number;
  /** Played for the team when its move time ran out (`timeoutMove`) */
  timeout?: boolean;
}

export interface DiamondState {
  pieces: number;
  seats: Seat[];
  /** Cell of each piece, per team */
  pos: number[][];
  /** Team to move */
  turn: number;
  teamMoves: number[];
  log: MoveRecord[];
  /** Team that filled its target arm first */
  winner: number | null;
  /** Why the game is over: a team arrived, or the round limit ran out with no arrival; null while playing */
  end: 'arrival' | 'rounds' | null;
}

/** `first`: index of the team that moves first */
export function newGame(teamCount: number, pieces: number, first = 0): DiamondState {
  const seats = SEATS_BY_COUNT[teamCount];
  if (!seats) throw new Error(`diamond: no layout for ${teamCount} teams`);
  const b = makeBoard(pieces);
  return {
    pieces: b.pieces,
    seats: [...seats],
    pos: seats.map((s) => [...b.armCells[s]]),
    turn: first % seats.length,
    teamMoves: seats.map(() => 0),
    log: [],
    winner: null,
    end: null,
  };
}

export const boardOf = (st: DiamondState) => makeBoard(st.pieces);
export const targetOf = (st: DiamondState, team: number): Seat => OPPOSITE[st.seats[team]];

/** Team on each cell, -1 when empty */
export function occupancy(st: DiamondState): Int8Array {
  const occ = new Int8Array(boardOf(st).cells.length).fill(-1);
  st.pos.forEach((cells, t) => cells.forEach((c) => (occ[c] = t)));
  return occ;
}

export interface Move {
  to: number;
  /** Start first. Among several jump routes to one cell, the one with the fewest jumps. */
  path: number[];
  hops: number;
}

/**
 * Every cell the piece on `from` can reach this turn: single steps and jump chains (BFS, so fewest jumps first).
 * A jump moves two cells along an axis, so a chain only lands on cells an even offset away from `from`: it can never
 * stand next to its own start and jump over it, and `parent` keeps it from landing back on the start.
 */
export function movesFrom(st: DiamondState, from: number, occ = occupancy(st)): Map<number, Move> {
  const b = boardOf(st);
  const out = new Map<number, Move>();
  for (const t of b.next[from]) if (t >= 0 && occ[t] < 0) out.set(t, { to: t, path: [from, t], hops: 0 });
  const parent = new Map<number, number>([[from, -1]]);
  let frontier = [from];
  while (frontier.length) {
    const nxt: number[] = [];
    for (const c of frontier) {
      for (let d = 0; d < DIRS.length; d++) {
        const over = b.next[c][d];
        if (over < 0 || occ[over] < 0) continue;
        const land = b.next[over][d];
        if (land < 0 || occ[land] >= 0 || parent.has(land)) continue;
        parent.set(land, c);
        nxt.push(land);
      }
    }
    frontier = nxt;
  }
  for (const [cell, par] of parent) {
    if (par < 0) continue;
    const path = [cell];
    while (parent.get(path[path.length - 1])! >= 0) path.push(parent.get(path[path.length - 1])!);
    path.reverse();
    out.set(cell, { to: cell, path, hops: path.length - 1 });
  }
  return out;
}

/** The farthest jump chain (most jumps) among `moves`, for the arrow on the board */
export function longestJump(moves: Map<number, Move>): Move | null {
  let best: Move | null = null;
  for (const m of moves.values()) if (m.hops > 0 && (!best || m.hops > best.hops)) best = m;
  return best;
}

/** The piece on `cell` has a step or a jump (a jump's first hop is enough) */
export function canMove(st: DiamondState, cell: number, occ = occupancy(st)): boolean {
  const b = boardOf(st);
  return b.next[cell].some((t, d) => {
    if (t < 0) return false;
    if (occ[t] < 0) return true;
    const land = b.next[t][d];
    return land >= 0 && occ[land] < 0;
  });
}

export function hasAnyMove(st: DiamondState, team: number, occ = occupancy(st)): boolean {
  return st.pos[team].some((c) => canMove(st, c, occ));
}

/** The team's piece `piece` has moved at least once (it may have come back home since) */
export function hasMoved(st: DiamondState, team: number, piece: number): boolean {
  return st.log.some((r) => r.team === team && r.piece === piece);
}

/**
 * Arrived: every cell of the target arm holds one of the team's pieces, or an opponent piece that has never moved
 * while its owner has made `STALL_MOVES` moves or more (so a team that keeps a back piece at home cannot keep others
 * from finishing, yet an early lead does not win past pieces that simply have not left yet).
 */
export function hasArrived(st: DiamondState, team: number, occ = occupancy(st)): boolean {
  const b = boardOf(st);
  let own = 0;
  for (const c of b.armCells[targetOf(st, team)]) {
    const t = occ[c];
    if (t === team) own++;
    else if (t < 0 || st.teamMoves[t] < STALL_MOVES || hasMoved(st, t, st.pos[t].indexOf(c))) return false;
  }
  return own > 0;
}

/** Pieces of the team inside its target arm */
export function piecesHome(st: DiamondState, team: number): number {
  const b = boardOf(st);
  const target = targetOf(st, team);
  return st.pos[team].filter((c) => b.arm[c] === target).length;
}

/** Steps from `cell` to the nearest cell of the arm `target` (0 inside it) */
function distanceTo(b: Board, cell: number, target: Seat): number {
  if (b.arm[cell] === target) return 0;
  return Math.min(...b.armCells[target].map((t) => hexDistance(b, cell, t)));
}

/** Sum over the team's pieces of the steps to the nearest target cell (0 inside it): the ranking measure */
export function remaining(st: DiamondState, team: number): number {
  const b = boardOf(st);
  const target = targetOf(st, team);
  return st.pos[team].reduce((sum, c) => sum + distanceTo(b, c, target), 0);
}

/**
 * The move played for the team to move when its time runs out: the one that cuts `remaining` the most. Ties go to the
 * piece farthest behind (stragglers catch up), then to the lowest cells, so the same position always gets the same
 * move. Null when the team cannot move.
 */
export function timeoutMove(st: DiamondState): { from: number; to: number } | null {
  if (st.end !== null) return null;
  const b = boardOf(st);
  const target = targetOf(st, st.turn);
  const occ = occupancy(st);
  let best: { from: number; to: number; key: number[] } | null = null;
  for (const from of st.pos[st.turn]) {
    const behind = distanceTo(b, from, target);
    for (const m of movesFrom(st, from, occ).values()) {
      // Bigger is better, compared left to right
      const key = [behind - distanceTo(b, m.to, target), behind, -from, -m.to];
      const i = best ? key.findIndex((v, k) => v !== best!.key[k]) : 0;
      if (!best || (i >= 0 && key[i] > best.key[i])) best = { from, to: m.to, key };
    }
  }
  return best && { from: best.from, to: best.to };
}

/** Plays the move of the current team's piece on `from` to `to`. Throws on an illegal move. */
export function applyMove(st: DiamondState, from: number, to: number, opts: { timeout?: boolean } = {}): DiamondState {
  if (st.end !== null) throw new Error('diamond: game over');
  const team = st.turn;
  const piece = st.pos[team].indexOf(from);
  if (piece < 0) throw new Error('diamond: not your piece');
  const occ = occupancy(st);
  const move = movesFrom(st, from, occ).get(to);
  if (!move) throw new Error('diamond: illegal move');
  const pos = st.pos.map((p, t) => (t === team ? p.map((c, i) => (i === piece ? to : c)) : p));
  const teamMoves = st.teamMoves.map((m, t) => (t === team ? m + 1 : m));
  const rec: MoveRecord = { team, teamMove: st.teamMoves[team], piece, path: move.path, hops: move.hops };
  if (opts.timeout) rec.timeout = true;
  const log = [...st.log, rec];
  const next: DiamondState = { ...st, pos, teamMoves, log };
  if (hasArrived(next, team)) return { ...next, winner: team, end: 'arrival' };
  if (log.length >= ROUND_LIMIT * st.seats.length) return { ...next, end: 'rounds' };
  return { ...next, turn: nextTurn(next, team) };
}

/** Rounds played so far (1-based while playing): every team's move counts, a passed turn does not */
export const roundOf = (st: DiamondState) => Math.min(ROUND_LIMIT, Math.floor(st.log.length / st.seats.length) + 1);

/** Next team after `team` that can move (a fully blocked team passes) */
function nextTurn(st: DiamondState, team: number): number {
  const occ = occupancy(st);
  for (let i = 1; i <= st.seats.length; i++) {
    const t = (team + i) % st.seats.length;
    if (hasAnyMove(st, t, occ)) return t;
  }
  return team;
}

/** Takes back the last move: the piece returns and its team moves again */
export function undoMove(st: DiamondState): DiamondState {
  const last = st.log[st.log.length - 1];
  if (!last) return st;
  const pos = st.pos.map((p, t) => (t === last.team ? p.map((c, i) => (i === last.piece ? last.path[0] : c)) : p));
  return {
    ...st,
    pos,
    turn: last.team,
    teamMoves: st.teamMoves.map((m, t) => (t === last.team ? m - 1 : m)),
    log: st.log.slice(0, -1),
    winner: null,
    end: null,
  };
}

export interface Ranked {
  team: number;
  rank: number;
  home: number;
  remaining: number;
}

/** Winner first, then the others by remaining distance, then by more pieces home; equal on both shares a rank */
export function ranking(st: DiamondState): Ranked[] {
  const rows = st.seats.map((_, team) => ({
    team,
    home: piecesHome(st, team),
    remaining: team === st.winner ? -1 : remaining(st, team),
  }));
  rows.sort((a, b) => a.remaining - b.remaining || b.home - a.home || a.team - b.team);
  const out: Ranked[] = [];
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    const rank = prev && prev.remaining === r.remaining && prev.home === r.home ? out[i - 1].rank : i + 1;
    out.push({ ...r, remaining: Math.max(0, r.remaining), rank });
  });
  return out;
}

/** Longest chain so far (0 = no jump yet) */
export function longestChain(log: readonly MoveRecord[]): number {
  return log.reduce((m, r) => Math.max(m, r.hops), 0);
}
