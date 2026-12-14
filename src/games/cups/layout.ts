/**
 * Where everything stands on the stall, in field pixels. The counter fills the lower half of the field: its back edge
 * hides the players' feet, the cups stand on it in one row, or in two when a row would make them too small to press
 * (a phone, or a crowded table).
 */

export interface Spot {
  x: number;
  /** Feet (players) or base (cups) */
  y: number;
  size: number;
}

export interface StallLayout {
  backY: number;
  frontY: number;
  cupW: number;
  cupH: number;
  cups: Spot[];
  /** Rows of cups, the back one first */
  rows: number;
  /** Width the time bar takes */
  barW: number;
}

export const CUP_ASPECT = 1.16;
/** One row as long as a cup keeps this share of the field height */
const ONE_ROW_MIN = 0.17;

export const isTall = (w: number, h: number) => w < h * 1.1;

export function stallLayout(w: number, h: number, m: number, final: boolean): StallLayout {
  const tall = isTall(w, h);
  const backY = h * (tall ? 0.4 : 0.47);
  const frontY = h * (tall ? 0.91 : 0.89);
  const rows = m > 0 && (w / m) * 0.88 < h * ONE_ROW_MIN ? 2 : 1;
  const cols = Math.ceil(m / rows);
  const cell = w / Math.max(1, cols);
  const cupW = Math.min(cell * 0.92, h * (rows === 2 ? (tall ? 0.173 : 0.2) : final ? (tall ? 0.28 : 0.3) : 0.27));
  // A final's cups stand far enough apart for the finalists to step up behind their own
  const step = final ? Math.min(cell, Math.max(cupW * 1.5, pickerSize(w, h) * 1.05)) : Math.min(cell, cupW * 1.26);
  const bases = rows === 2 ? [tall ? 0.64 : 0.63, tall ? 0.855 : 0.86] : [tall ? 0.79 : 0.84];
  const cups = Array.from({ length: m }, (_, i) => {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? m - cols * row : cols;
    return { x: w / 2 + ((i % cols) - (inRow - 1) / 2) * step, y: h * bases[row], size: cupW };
  });
  return {
    backY,
    frontY,
    cupW,
    cupH: cupW * CUP_ASPECT,
    cups,
    rows,
    barW: Math.min(w * 0.9, Math.max(w * 0.5, step * cols)),
  };
}

/** Size of the one picking, who stands at the middle of the counter */
export const pickerSize = (w: number, h: number) => Math.min(h * (isTall(w, h) ? 0.37 : 0.5), w * 0.44);

/** Everyone's own place behind the counter, left and right of the picker; `rows` > 1 when they stand in several */
export function homeSpots(w: number, h: number, n: number): { spots: Spot[]; rows: number } {
  const { backY } = stallLayout(w, h, 1, false);
  const perSide = Math.ceil(n / 2);
  const side = w / 2 - pickerSize(w, h) * 0.4;
  const rows = Math.min(3, Math.ceil((perSide * h * 0.145) / side));
  const perRow = Math.ceil(perSide / rows);
  const step = side / perRow;
  const size = Math.min(h * 0.25, step * (rows > 1 ? 1.3 : 1.18));
  const spots = Array.from({ length: n }, (_, i) => {
    const left = i % 2 === 0;
    const k = Math.floor(i / 2);
    const row = Math.floor(k / perRow);
    const fromEdge = ((k % perRow) + 0.5 + (row % 2 ? 0.3 : 0)) * step;
    return {
      x: left ? fromEdge : w - fromEdge,
      y: backY + size * 0.2 - row * size * 0.5,
      size: size * 0.9 ** row,
    };
  });
  return { spots, rows };
}

/** The final: `count` finalists along the counter, the rest far behind them */
export function finalSpots(w: number, h: number, count: number, rest: number): { front: Spot[]; back: Spot[] } {
  const { backY } = stallLayout(w, h, 1, true);
  const size = Math.min(pickerSize(w, h), h * 0.42, (w / count) * 0.96);
  const front = Array.from({ length: count }, (_, i) => ({
    x: count === 2 ? w * (i ? 0.82 : 0.18) : ((i + 0.5) / count) * w,
    y: backY + size * 0.2,
    size,
  }));
  const span = count === 2 ? w * 0.4 : w * 0.94;
  const small = h * 0.15;
  const perRow = Math.max(1, Math.min(rest, Math.floor(span / (small * 0.8))));
  const back = Array.from({ length: rest }, (_, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, rest - row * perRow);
    return {
      x: w / 2 + ((i % perRow) - (inRow - 1) / 2) * Math.min(small, span / perRow),
      y: backY - small * (0.05 + row * 0.55),
      size: small * 0.95 ** row,
    };
  });
  return { front, back };
}
