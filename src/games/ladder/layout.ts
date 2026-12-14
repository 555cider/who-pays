import type { MemberColor } from '../../data/roster';
import type { LadderGame } from './engine';

/**
 * Where everything on the ladder's field stands, in field pixels: characters on a beam at the top, neon rails down to
 * a row of stalls, a rider dropping into the stall under its rail at the end.
 */

/** Neon of each member color, bright enough to glow on the night sky; a second member of a color gets the pale one */
const NEON: Record<MemberColor, [string, string]> = {
  red: ['#FF5C5C', '#FFB0A6'],
  orange: ['#FF9340', '#FFCB99'],
  amber: ['#FFD93B', '#FFF0A8'],
  green: ['#4ADE80', '#B4F5C8'],
  teal: ['#2EE6D0', '#A9F7EC'],
  blue: ['#5CA3FF', '#B5D5FF'],
  violet: ['#B08CFF', '#DCCBFF'],
  pink: ['#FF7AC8', '#FFC2E5'],
  slate: ['#C3D0E6', '#F1F5FB'],
};

/** Neon color per start rail */
export function neonColors(game: LadderGame): string[] {
  const seen = new Map<MemberColor, number>();
  return game.riders.map(({ color }) => {
    const k = seen.get(color) ?? 0;
    seen.set(color, k + 1);
    return (NEON[color] ?? NEON.slate)[k % 2];
  });
}

/** Engine heights: every rung is between the two. Above `FIRST` a rider leaves the beam, below `DROP` falls into the stall */
const FIRST = 0.07;
const DROP = 0.95;
/** Ride time of a rung crossing, in rung levels: wide columns don't stall a rider */
const CROSS_LEVELS = 1.3;

/** A straight piece of a rider's way, with the ride units at its ends */
export interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  u1: number;
  u2: number;
  /** Ladder rung under a crossing, -1 on a rail */
  rung: number;
}

export interface LaneGeom {
  segs: Seg[];
  units: number;
  /** Rungs in riding order, with the ride share at which each crossing starts */
  crossings: { at: number; rung: number }[];
}

export interface Geometry {
  width: number;
  height: number;
  colW: number;
  /** Character size (its square box) */
  char: number;
  /** Neon tube thickness */
  tube: number;
  nameFont: number;
  nameLines: number;
  rankFont: number;
  /** The bet stall says 당첨 over its rank instead of beside it */
  stackSign: boolean;
  /** Character centre at the start and inside the stall */
  startY: number;
  endY: number;
  /** Top of the beam they stand on */
  beamY: number;
  /** The last rungs are over here: a rider's middle where the drop starts, and the top of the highest sign under it */
  railEnd: number;
  signTop: number;
  stall: { w: number; top: number; awning: number; open: number; counter: number };
  xOf: (col: number) => number;
  yOf: (y: number) => number;
  lanes: LaneGeom[];
  /** Ride share at which each rung first gets ridden (it appears then) */
  rungAt: number[];
}

/** Text width in ems: Latin letters, digits and spaces are narrower than Hangul */
const emWidth = (s: string) => [...s].reduce((w, c) => w + (c === ' ' ? 0.3 : /[\x20-\x7e]/.test(c) ? 0.62 : 0.96), 0);

/** A name in as few lines as `max` ems allow: broken at its spaces first, inside a word only when it is too long */
export function nameRows(name: string, max: number): string[] {
  const rows: string[] = [];
  for (const word of name.trim().split(/\s+/)) {
    const last = rows[rows.length - 1];
    if (last !== undefined && emWidth(`${last} ${word}`) <= max) {
      rows[rows.length - 1] = `${last} ${word}`;
      continue;
    }
    let row = '';
    for (const c of word) {
      if (row && emWidth(row + c) > max) {
        rows.push(row);
        row = '';
      }
      row += c;
    }
    rows.push(row);
  }
  return rows;
}

/** Ems of a name that fit a column */
export const nameEms = (g: Pick<Geometry, 'colW' | 'nameFont'>) => (g.colW - 5) / g.nameFont;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** `su`: the stage's pixel (stage.css) */
export function buildGeometry(game: LadderGame, width: number, height: number, su: number): Geometry {
  const n = game.riders.length;
  const wide = width >= 700;
  // two or three players: the rails stay close enough to read as one ladder
  const colW = Math.min(width / n, height * 0.95);
  const left = (width - colW * n) / 2;
  const char = Math.min(colW * 1.14, height * (n <= 4 ? 0.21 : 0.185));
  const tube = clamp(colW * 0.055, 3.5, 8 * su);

  const nameFont = wide ? clamp(colW * 0.17, 16 * su, 23 * su) : clamp(colW * 0.2, 11, 15);
  const nameLines = Math.max(...game.riders.map((p) => nameRows(p.name, (colW - 5) / nameFont).length));

  const stallW = Math.min(colW * 0.92, char * 1.9);
  const rankFont = wide ? clamp(stallW * 0.24, 17 * su, 32 * su) : clamp(stallW * 0.28, 11.5, 20);
  const stackSign = stallW < rankFont * 4.6;
  const awning = Math.max(char * 0.3, rankFont * 1.5);
  const open = char * 0.66;
  const counter = nameLines * nameFont * 1.15 + nameFont * 0.55;
  const top = height - awning - open - counter - 2;

  const startY = 12 * su + char * 0.56;
  const beamY = startY + char * 0.44;
  const firstY = beamY + char * 0.22;
  const signTop = Math.min(top, top + awning * 0.94 - rankFont * (stackSign ? 2.5 : 1.35));
  const railEnd = signTop - char * 0.42;
  const endY = top + awning + open - char * 0.37;
  const xOf = (c: number) => left + (c + 0.5) * colW;
  const yOf = (y: number) => {
    const [y1, y2, a, b] =
      y <= FIRST ? [0, FIRST, startY, firstY] : y <= DROP ? [FIRST, DROP, firstY, railEnd] : [DROP, 1, railEnd, endY];
    return a + ((y - y1) / (y2 - y1)) * (b - a);
  };

  const { rungs, levels } = game.ladder;
  const crossUnits = CROSS_LEVELS / Math.max(1, levels);
  const rungAt: number[] = new Array(rungs.length).fill(1);
  const lanes = game.lanes.map(({ path: { points } }) => {
    const segs: Seg[] = [];
    let u = 0;
    // Two riders cross every rung in opposite directions: their trails run side by side
    const shift = (i: number) => {
      const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
      const dir = c && i > 0 && c.y === b.y ? c.col - b.col : a && c && a.y === b.y ? b.col - a.col : 0;
      return -dir * tube * 0.7;
    };
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const crossing = a.y === b.y;
      const len = crossing ? crossUnits : b.y - a.y;
      const rung = crossing ? rungs.findIndex((r) => r.left === Math.min(a.col, b.col) && r.y === a.y) : -1;
      segs.push({
        x1: xOf(a.col),
        y1: yOf(a.y) + shift(i - 1),
        x2: xOf(b.col),
        y2: yOf(b.y) + shift(i),
        u1: u,
        u2: u + len,
        rung,
      });
      u += len;
    }
    const crossings = segs.filter((s) => s.rung >= 0).map((s) => ({ at: s.u1 / u, rung: s.rung }));
    for (const c of crossings) rungAt[c.rung] = Math.min(rungAt[c.rung], c.at);
    return { segs, units: u, crossings };
  });

  return {
    width,
    height,
    colW,
    char,
    tube,
    nameFont,
    nameLines,
    rankFont,
    stackSign,
    startY,
    endY,
    beamY,
    railEnd,
    signTop,
    stall: { w: stallW, top, awning, open, counter },
    xOf,
    yOf,
    lanes,
    rungAt,
  };
}

/** How far a segment is ridden at ride units `u`, 0..1 */
export const segShare = (s: Seg, u: number) => clamp((u - s.u1) / (s.u2 - s.u1 || 1), 0, 1);

/** Camera over the field: scale and offset of the field's corner */
export interface Camera {
  z: number;
  x: number;
  y: number;
}

/** The closing shot: the bet stalls and their neighbours, feet on the field's bottom, never past the ladder's sides */
export function closeShot(game: LadderGame, g: Geometry): Camera {
  const lo = Math.min(...game.betSlots);
  const hi = Math.max(...game.betSlots);
  const z = clamp(g.width / (g.colW * (hi - lo + 4)), 1, 1.75);
  const x = clamp(g.width / 2 - ((g.xOf(lo) + g.xOf(hi)) / 2) * z, g.width * (1 - z), 0);
  return { z, x, y: g.height * (1 - z) };
}
