import { HORIZON } from '../stage/StageBackdrop';

/**
 * The track as the camera sees it: an alley running left to right, looked at from above and a little from behind.
 * Depth `t` goes from 0 (far edge) to 1 (near edge); things shrink toward the far edge, and a line across the track
 * leans from upper left to lower right. Progress is in % of the course, everything else in stage pixels.
 */

/** Size of things at the far edge (1 at the near edge) */
const FAR = 0.76;
/** Lean of a line across the track, as a share of the stage width: more with many lanes, so the start is no pile */
const leanOf = (n: number) => Math.min(0.15, 0.1 + Math.max(0, n - 6) * 0.009);
/** Units of the backdrop's picture (StageBackdrop draws 1600 × 900, sliced to the stage) */
const PIC_W = 1600;
const PIC_H = 900;

export interface Lane {
  /** Depth 0..1 and the ground line the feet stand on */
  t: number;
  y: number;
  scale: number;
  /** Character box in px */
  size: number;
  top: number;
  height: number;
}

export interface Track {
  w: number;
  h: number;
  /** The stage's pixel, smaller on a phone */
  u: number;
  /** One unit of the backdrop's picture in px, so the moving stalls sit where the still ones are */
  pic: number;
  horizon: number;
  /** Far and near edge of the track */
  top: number;
  bottom: number;
  /** Lowest line for text (TV safe area) */
  floor: number;
  /** Text stays between these */
  left: number;
  right: number;
  /** Where the camera's progress sits on screen */
  eye: number;
  lean: number;
  lanes: Lane[];
  /** Widest zoom: px per % of the course at the near edge */
  maxPx: number;
  /** Where the finish line comes to rest on screen */
  finishX: number;
  /** And once everyone is in: more room for them behind it */
  endX: number;
  /** Room kept for a name tag left of the last runner */
  tagRoom: number;
  bannerW: number;
  bannerH: number;
  bannerY: number;
}

/** `field` is the play area inside the stage (under the HUD, inside the TV's safe area) */
export function layTrack(
  stage: { w: number; h: number },
  field: { x: number; y: number; w: number; h: number },
  n: number,
): Track {
  const { w, h } = stage;
  const wide = w >= 1024;
  const u = wide ? Math.min(2.4, Math.max(0.85, Math.min(w / 1280, h / 720))) : 0.62;
  const pic = Math.max(w / PIC_W, h / PIC_H);
  const horizon = h / 2 + (HORIZON - 0.5) * PIC_H * pic;
  const top = horizon + (wide ? 34 * u : 40);
  const bottom = field.y + field.h - (wide ? 46 * u : 48);
  const gap = (bottom - top) / n;
  const near = wide ? Math.min(210 * u, 72 * u + gap * 1.15) : Math.min(w * 0.27, 40 + gap * 0.95);
  // far lanes are narrower, but never so narrow that two name tags touch
  const weight = (i: number) => 0.84 + (0.32 * (i + 0.5)) / n;
  let y = top;
  const lanes = Array.from({ length: n }, (_, i) => {
    const height = gap * weight(i);
    const laneTop = y;
    y += height;
    const feet = laneTop + height * (n > 4 ? 0.8 : 0.66);
    const t = (feet - top) / (bottom - top);
    const scale = scaleAt(t);
    return { t, y: feet, scale, size: near * scale, top: laneTop, height };
  });
  return {
    w,
    h,
    u,
    pic,
    horizon,
    top,
    bottom,
    floor: field.y + field.h,
    left: field.x,
    right: field.x + field.w,
    eye: w / 2,
    lean: leanOf(n) * w,
    lanes,
    maxPx: wide ? w * 0.036 : w * 0.03,
    finishX: w * 0.68,
    endX: w * (wide ? 0.6 : 0.48),
    tagRoom: wide ? 130 * u : 76,
    bannerW: wide ? 350 * u : 190,
    bannerH: wide ? 78 * u : 44,
    bannerY: field.y + (wide ? 10 * u : 86),
  };
}

export const scaleAt = (t: number) => FAR + (1 - FAR) * t;

/** Screen x of a point `progress` along the course at depth `t` */
export const xAt = (k: Track, t: number, progress: number, cam: number, px: number) =>
  k.eye + (progress - cam) * px * scaleAt(t) + k.lean * (t - 0.5);
