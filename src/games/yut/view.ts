import { CENTER, FINISHED, HOME, STATION_XY } from './engine';

/**
 * Where things stand on screen. The square board lies on the ground and is seen in perspective: `project` maps a
 * board point (u, v), both 0..1 with v = 1 at the near edge, to the field. Cells, lines, sticks and pieces all go
 * through it, so nothing can drift off the board.
 */

/** Depth of the board: its far edge is drawn 1/(1 + DEPTH) as wide as its near edge */
const DEPTH = 0.56;
/** Near and far edge (v = 1, v = 0) as a share of the field height: the sky above holds the call line */
const NEAR = 0.95;
const FAR = 0.25;
/** The mat reaches this far into the 0..1 square from each side */
export const MAT_EDGE = 0.015;
/** The camera never comes closer than this: sprites are laid out at this size and scaled down, so they stay sharp */
export const ZOOM_MAX = 1.5;
/** On-screen height of a flat circle over its width */
export const FLAT = 0.5;

export interface Pt {
  x: number;
  y: number;
  /** Size here relative to the near edge */
  s: number;
}

export interface YutFieldView {
  w: number;
  h: number;
  /** Width of the whole 0..1 square at the near edge */
  span: number;
  y0: number;
  c: number;
  /** Height of a character at the near edge */
  piece: number;
  /** Where the sticks come down */
  sticks: Pt;
  /** Stick length */
  stick: number;
}

export function makeView(w: number, h: number, n: number): YutFieldView {
  const c = ((NEAR - FAR) * h) / (1 - 1 / (1 + DEPTH));
  const crowd = n <= 3 ? 1.15 : n <= 8 ? 1 : n <= 12 ? 0.8 : n <= 20 ? 0.66 : 0.54;
  const view: YutFieldView = {
    w,
    h,
    span: Math.min(w, h * 2) / (1 - 2 * MAT_EDGE),
    y0: NEAR * h - c,
    c,
    piece: Math.min(w * 0.165, h * 0.215) * crowd,
    sticks: { x: 0, y: 0, s: 1 },
    stick: Math.min(w * 0.17, h * 0.225),
  };
  view.sticks = project(view, 0.5, 0.75);
  return view;
}

export function project(view: YutFieldView, u: number, v: number): Pt {
  const s = 1 / (1 + DEPTH * (1 - v));
  return { x: view.w / 2 + (u - 0.5) * view.span * s, y: view.y0 + view.c * s, s };
}

/** Character height at a point: shrinks a little less than the board does, so the far row stays readable */
export const pieceAt = (view: YutFieldView, s: number) => view.piece * s ** 0.7;

/**
 * Standing room beside the mat, at the right for the pieces waiting to enter (`side` 1) and at the left for the ones
 * that arrived (-1). The mat narrows with distance, so rows start by the mat's edge at mid-depth and hold more the
 * further back they are. Always `count` spots: a crowd too big for the room stands in front of one another.
 */
export function sideSlots(view: YutFieldView, count: number, side: 1 | -1): Pt[] {
  for (let gap = 0.19; ; gap -= 0.01) {
    const out: Pt[] = [];
    const pack = 0.5 + gap * 2.1;
    for (let v = 0.5; v > -0.2 && out.length < count; v -= gap) {
      const edge = project(view, 1 - MAT_EDGE, v);
      const wide = pieceAt(view, edge.s) * 0.84;
      const right = (view.w + Math.min(view.w, view.span)) / 2;
      let x = Math.min(edge.x + wide * 0.56, right - wide * 0.46);
      do {
        out.push({ ...edge, x: side > 0 ? x : view.w - x });
        x += wide * pack;
      } while (x + wide * 0.46 <= right && out.length < count);
    }
    if (out.length < count && gap > 0.05) continue;
    const room = out.length;
    for (let i = 0; out.length < count; i++) {
      const p = out[i % room];
      const step = pieceAt(view, p.s) * 0.16 * (1 + Math.floor(i / room));
      out.push({ ...p, x: p.x - side * step, y: p.y + step * 0.6 });
    }
    return out;
  }
}

/** The finishing hop leaves the board here, before the leap to the arrival side */
export const exitPt = (view: YutFieldView) => project(view, 0.95, 1.02);

/** Board point of a station; home and finished pieces stand in their side slots instead */
export function stationPt(view: YutFieldView, s: number, home: Pt): Pt {
  if (s === HOME) return home;
  if (s === FINISHED) return exitPt(view);
  return project(view, STATION_XY[s].x, STATION_XY[s].y);
}

/** Shortcuts as station lists: from 모, from 뒷모, from 방 */
export const SHORTCUTS = [
  [5, 20, 21, CENTER, 23, 24, 15],
  [10, 25, 26, CENTER, 27, 28, 0],
  [CENTER, 27, 28, 0],
];

/** The shortcut a piece on station `s` takes or is on, or -1 */
export function shortcutOf(s: number): number {
  if (s === CENTER) return 2;
  if (s === 5 || s === 20 || s === 21 || s === 23 || s === 24) return 0;
  if (s === 10 || (s >= 25 && s <= 28)) return 1;
  return -1;
}
