/**
 * Keyboard cursor on the diamond board, in screen coordinates (cell centers as drawn), so it works for any board size
 * and team count. Rows lie on one y; a row above or below sits 1.5 units away and its cells are offset by half a cell.
 */

export type Dir = 'left' | 'right' | 'up' | 'down';

export const KEY_DIR: Record<string, Dir> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

const EPS = 1e-6;
/** Half the distance between neighbours in a row: the two cells right above or below one cell */
const HALF = Math.sqrt(3) / 2;

/**
 * The cell the cursor moves to, or -1 when the board ends there (the caller then lets focus leave the board).
 * Left and right stay in the row; up and down take one of the two touching cells in the next row, the one nearer
 * `colX` (the x where a run of up/down presses started) so repeated presses keep to a column instead of drifting.
 */
export function stepCursor(pts: readonly (readonly [number, number])[], from: number, dir: Dir, colX?: number): number {
  const [x, y] = pts[from];
  let best = -1;
  let bestScore = Infinity;
  for (let c = 0; c < pts.length; c++) {
    if (c === from) continue;
    const dx = pts[c][0] - x;
    const dy = pts[c][1] - y;
    let score: number;
    if (dir === 'left' || dir === 'right') {
      if (Math.abs(dy) > EPS || (dir === 'left' ? dx > -EPS : dx < EPS)) continue;
      score = Math.abs(dx);
    } else {
      if ((dir === 'up' ? dy > -EPS : dy < EPS) || Math.abs(Math.abs(dy) - 1.5) > EPS) continue;
      if (Math.abs(dx) > HALF + EPS) continue;
      // Nearer the column first; on a tie (the first press of a run) lean toward the board's middle
      score = Math.abs(pts[c][0] - (colX ?? x)) * 10 + Math.abs(pts[c][0]) * 1e-3;
    }
    if (score < bestScore - EPS) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

/** Where the cursor starts a turn: the previous spot if it is one of `cells`, else the nearest of them (to the middle when there is none) */
export function startCell(
  pts: readonly (readonly [number, number])[],
  cells: readonly number[],
  prev?: number,
): number | null {
  if (!cells.length) return null;
  if (prev !== undefined && cells.includes(prev)) return prev;
  const [px, py] = prev !== undefined ? pts[prev] : [0, 0];
  let best = cells[0];
  let bestD = Infinity;
  for (const c of cells) {
    const d = Math.hypot(pts[c][0] - px, pts[c][1] - py);
    if (d < bestD - EPS) {
      best = c;
      bestD = d;
    }
  }
  return best;
}
