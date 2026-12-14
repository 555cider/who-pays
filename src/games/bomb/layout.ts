/** Where everyone stands on the stage: on the round platform while in play, behind it once they have left */

export interface Spot {
  /** Feet */
  x: number;
  y: number;
  /** Sprite size (px) */
  s: number;
}

export interface Scene {
  w: number;
  h: number;
  /** Centre of the platform's top */
  cx: number;
  cy: number;
  /** Ellipse the players stand on */
  rx: number;
  ry: number;
  /** Platform top */
  px: number;
  py: number;
  /** Platform thickness */
  depth: number;
  /** Feet of those who left */
  backY: number;
  /** Room a name tag takes under the feet */
  tag: number;
}

/** `horizon` = where the ground starts, in field pixels */
export function sceneOf(w: number, h: number, horizon: number): Scene {
  const cy = h * 0.615;
  const ry = Math.min(h * 0.285, w * 0.36);
  const rx = Math.min(w * 0.425, ry * 2.6);
  const py = ry * 1.15;
  return {
    w,
    h,
    cx: w / 2,
    cy,
    rx,
    ry,
    px: rx * 1.13,
    py,
    depth: ry * 0.2,
    backY: Math.min(Math.max(horizon + 4, cy - py + ry * 0.1), cy - py * 0.72),
    tag: Math.max(18, ry * 0.15),
  };
}

/**
 * Half of the seats, in degrees from the near edge (180 = the far edge): never at 0, which would hide the words in the
 * middle, and the far ones close together, which leaves both wings to those who left.
 */
const HALF: Record<number, number[]> = {
  3: [64, 180],
  4: [54, 155],
  5: [42, 102, 180],
  6: [38, 92, 153],
  7: [30, 80, 125, 180],
  8: [25, 68, 112, 155],
};
function halfOf(m: number): number[] {
  if (HALF[m]) return HALF[m];
  const step = 360 / m;
  const out: number[] = [];
  for (let u = step / 2; u < 180 - 1e-6; u += step) out.push(u - 5 * Math.sin((u * Math.PI) / 90));
  if (m % 2) out.push(180);
  return out;
}

/** The platform's far rim at `x`: what stands behind it is hidden below this */
export function rimAt({ cx, cy, px, py }: Scene, x: number): number {
  return cy - py * Math.sqrt(Math.max(0, 1 - ((x - cx) / px) ** 2));
}

/** Share of the field height a player may take, by how many are left */
const TALL = [0, 0.46, 0.44, 0.33, 0.3, 0.28, 0.26];

/** Spots of the `m` players on the platform, clockwise; `holding` = the one left stands beside the bomb */
export function seatSpots(sc: Scene, m: number, holding: boolean): Spot[] {
  const { w, h, cx, cy, rx, ry } = sc;
  const tall = (TALL[m] ?? 0.25) * h;
  if (m <= 0) return [];
  if (m === 1) {
    const s = Math.min(tall, w * 0.5);
    return [{ x: holding ? cx - s * 0.42 : cx, y: cy + ry * 0.32, s }];
  }
  if (m === 2) {
    const s = Math.min(tall, w * 0.36);
    const dx = Math.min(rx * 0.92, w / 2 - s * 0.52);
    return [
      { x: cx + dx, y: cy + ry * 0.3, s },
      { x: cx - dx, y: cy + ry * 0.3, s },
    ];
  }
  const half = halfOf(m);
  const at = (u: number, side: number) => {
    const a = (u * Math.PI) / 180;
    return { x: cx + side * Math.sin(a) * rx, y: cy + Math.cos(a) * ry };
  };
  const right = half.filter((u) => u < 180);
  const pts = [
    ...(half.includes(180) ? [at(180, 1)] : []),
    ...[...right].reverse().map((u) => at(u, 1)),
    ...right.map((u) => at(u, -1)),
  ];
  // as tall as fits: nobody covers a neighbour's face or name
  let s = Math.min(tall, w * 0.3);
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      const dx = Math.abs(pts[i].x - pts[j].x);
      const dy = Math.abs(pts[i].y - pts[j].y);
      s = Math.min(s, Math.max(dx / 0.84, dy - sc.tag));
    }
  s = Math.max(s, h * 0.095);
  return pts.map((p) => ({ ...p, s: Math.min(s, Math.max(p.y, h * 0.095)) }));
}

/** Rows of the words and the big fuse in the middle, in shares of their unit `u` (sum = MIDDLE_H) */
export const MIDDLE_ROWS = { count: 0.15, pass: 0.26, gap: 0.03, rope: 0.32, gap2: 0.03, under: 0.22 };
const MIDDLE_H = Object.values(MIDDLE_ROWS).reduce((a, b) => a + b, 0);

/**
 * Where the words and the big fuse go: the widest box on the mat clear of everyone on it (head, name tag, and the bomb
 * held on the side towards the middle, `shell(s)` its radius once hot), up to the platform's front. `u` is the row
 * unit (≈ ry when there is room).
 */
export function middleOf(
  sc: Scene,
  spots: Spot[],
  shell: (s: number) => number,
): { top: number; w: number; u: number } {
  const { cx, cy, ry, px, py, h } = sc;
  // the last two stand on either side: the box goes under their feet
  const two = spots.length <= 2;
  const boxes = two
    ? []
    : spots.flatMap((p) => {
        const dx = Math.abs(p.x - cx);
        const r = shell(p.s);
        const hand = p.y - p.s * 0.36;
        return [
          { x: dx - p.s * 0.47, y0: p.y - p.s * 0.95, y1: p.y + sc.tag * 1.35 },
          { x: dx - p.s * 0.47 - r * 2, y0: hand - r, y1: hand + r },
        ];
      });
  let best = { top: cy - ry * 0.62, w: px * 0.5, u: 0 };
  for (const share of [0.86, 0.76, 0.66, 0.56, 0.48]) {
    const w = px * share;
    let top = two ? cy + ry * 0.3 + sc.tag * 1.35 : cy - ry * 0.66;
    let bottom = Math.min(h - ry * 0.06, cy + py * 0.98);
    // below what stands behind the box, above what stands in front of it
    for (const b of boxes) {
      if (b.x >= w / 2) continue;
      if (b.y0 + b.y1 < 2 * cy - ry * 0.3) top = Math.max(top, b.y1);
      else bottom = Math.min(bottom, b.y0);
    }
    const u = Math.min(ry, (bottom - top) / MIDDLE_H);
    // in the room it has, a little high
    const at = { top: top + Math.max(0, bottom - top - u * MIDDLE_H) * 0.4, w, u };
    if (u >= ry * 0.7) return at;
    if (u > best.u) best = at;
  }
  return best;
}

/** Spot of the `i`-th player (0-based) to leave, of `total`: both wings behind the platform, from the outside in */
export function backSpot(sc: Scene, i: number, total: number): Spot {
  const side = i % 2 ? 1 : -1;
  const perSide = Math.ceil(total / 2);
  const rows = perSide > 7 ? 2 : 1;
  const cols = Math.ceil(perSide / rows);
  const k = Math.floor(i / 2);
  const row = k % rows;
  const wing = sc.w * 0.36;
  const pitch = Math.min(wing / Math.max(1, cols - 0.5), sc.h * 0.17);
  const s = Math.min(sc.h * 0.155, Math.max(pitch * 1.12, sc.h * 0.085));
  const inset = s * 0.5 + (Math.floor(k / rows) + row * 0.5) * pitch;
  const x = side < 0 ? inset : sc.w - inset;
  // only the feet go behind the rim
  return { x, y: Math.min(sc.backY, rimAt(sc, x) + s * 0.12) - row * s * 0.8, s };
}

/** The rotation of `spots` that moves the players the least from where they stand */
export function nearestTurn(spots: Spot[], now: ({ x: number; y: number } | undefined)[]): Spot[] {
  const m = spots.length;
  let best = 0;
  let bestCost = Infinity;
  for (let r = 0; r < m; r++) {
    let cost = 0;
    for (let i = 0; i < m; i++) {
      const p = now[i];
      const q = spots[(i + r) % m];
      if (p) cost += (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
    }
    if (cost < bestCost - 1e-6) {
      bestCost = cost;
      best = r;
    }
  }
  return spots.map((_, i) => spots[(i + best) % m]);
}
