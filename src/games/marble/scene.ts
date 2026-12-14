import { colorOf, type Mood } from '../../data/roster';
import { BALL_FILL, type BallArt, artKey } from './ballArt';
import { BALL_R, BAR_HALF, type Ball, type MarbleEvents, type MarbleSimulation, PORTAL_PULL, WORLD_W } from './engine';
import {
  BULB,
  bulb,
  bumper,
  burst,
  disc,
  drawArm,
  drawBar,
  gloss,
  glow,
  lantern,
  neonStar,
  pad,
  padColor,
  starfield,
  swirl,
} from './sprites';

/**
 * The picture of the marble drop: a pachinko machine at the night market. Everything here is view-only (bulbs that
 * flash when hit, light trails, sparks); the engine is read, never told.
 */

/** Balls are drawn larger than they collide: they roll in front of the pegs and behind the rails' front lip */
export const DRAW_R = BALL_R * 1.62;
/** Top of the machine: its sign hangs above the start */
export const TOP = -100;
/** Bottom of the pockets under the finish line */
export const bottomOf = (sim: MarbleSimulation) => sim.finishY + 106;

const TAU = Math.PI * 2;
/** A peg stays lit this long after a touch (ms) */
const PEG_LIT = 420;
/** A ball's light trail, in course seconds */
const TRAIL = 0.3;
const FONT = '"Pretendard Variable", Pretendard, sans-serif';

/** Board colors down the course, taken in turn by its sections */
const PALETTE = [
  { board: '#2A1C74', accent: '#FF7AC2' },
  { board: '#114182', accent: '#5CE1FF' },
  { board: '#5E1B68', accent: '#FFC857' },
  { board: '#0E4F63', accent: '#7CF5B5' },
] as const;
const paletteAt = (i: number) => PALETTE[((i % PALETTE.length) + PALETTE.length) % PALETTE.length];
/** Spinning bars are the same neon yellow everywhere, so they read as one kind of thing */
const SPINNER = '#FFD84D';
/** Each portal's color, shared by its mouth and its way out */
export const PORTAL_COLORS = ['#C084FC', '#2DD4BF'] as const;
/** Drawn radius of a portal's well (it swallows at `PORTAL_R`) */
const WELL = 27;

// ---------- view state ----------

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  life: number;
  color: string;
  puff: boolean;
}

interface Look {
  trail: { x: number; y: number; t: number }[];
  rot: number;
  spin: number;
  /** Frame time of the last bumper hit */
  hitAt: number;
  /** Frame time it started to drop into its pocket, and from where */
  settle?: { t: number; x: number; y: number };
  /** Name tag: its opacity, and its width at 1px type */
  tag: number;
  tagWidth: number;
}

export interface Scene {
  art: BallArt;
  looks: Map<string, Look>;
  /** Frame time each peg was last touched */
  pegHit: Float64Array;
  /** Accent color of each peg, wall and spinner, from the section it stands in */
  pegAccent: string[];
  wallAccent: string[];
  spinAccent: string[];
  sparks: Spark[];
  /** 1 while the gate holds the balls, 0 once open */
  gate: number;
  /** 0..1: the deciding moment darkens all but its contenders */
  dim: number;
  reduce: boolean;
}

export function createScene(sim: MarbleSimulation, art: BallArt, reduce: boolean): Scene {
  const accentAt = (y: number) => {
    const i = sim.sections.findIndex((s) => y < s.y1);
    return paletteAt(i < 0 ? sim.sections.length - 1 : i).accent;
  };
  return {
    art,
    reduce,
    looks: new Map(
      sim.balls.map((b) => [b.participant.id, { trail: [], rot: 0, spin: 0, hitAt: -1e9, tag: 1, tagWidth: 0 }]),
    ),
    pegHit: new Float64Array(sim.pegs.length).fill(-1e9),
    pegAccent: sim.pegs.map((p) => accentAt(p.y)),
    wallAccent: sim.walls.map((w) => accentAt(Math.min(w.y1, w.y2) + 1)),
    spinAccent: sim.spinners.map((s) => accentAt(s.cy)),
    sparks: [],
    gate: 1,
    dim: 0,
  };
}

/** Follows one engine step: lit pegs, trails, spins, sparks */
export function stepScene(scene: Scene, sim: MarbleSimulation, ev: MarbleEvents, dt: number, ts: number) {
  const { looks, pegHit, sparks, reduce } = scene;
  for (const b of sim.balls) {
    if (b.finished) continue;
    const look = looks.get(b.participant.id)!;
    look.trail.push({ x: b.x, y: b.y, t: sim.elapsed });
    while (sim.elapsed - look.trail[0].t > TRAIL) look.trail.shift();
    for (let i = 0; i < sim.pegs.length; i++) {
      const p = sim.pegs[i];
      const reach = p.r + BALL_R + 5;
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      if (Math.abs(dx) > reach || Math.abs(dy) > reach || dx * dx + dy * dy > reach * reach) continue;
      // the engine marks a bumper's hit itself
      if (p.bumper && p.glow > 0.06) continue;
      if (p.bumper && ts - pegHit[i] > 90) {
        look.hitAt = ts;
        if (!reduce) {
          look.spin += Math.sign(dx || 1) * 16;
          const a = Math.atan2(dy, dx);
          for (let k = 0; k < 7 && sparks.length < 60; k++) {
            const q = a + (Math.random() - 0.5) * 2.2;
            const v = 120 + Math.random() * 190;
            sparks.push({
              x: p.x + Math.cos(a) * p.r,
              y: p.y + Math.sin(a) * p.r,
              vx: Math.cos(q) * v,
              vy: Math.sin(q) * v,
              t: 0,
              life: 0.35 + Math.random() * 0.2,
              color: k % 2 ? '#FFF1B8' : scene.pegAccent[i],
              puff: false,
            });
          }
        }
      }
      pegHit[i] = ts;
    }
    // upright, leaning into the roll; a bumper sets it swinging
    if (!reduce) {
      const lean = Math.max(-0.4, Math.min(0.4, b.vx / 500));
      look.spin += ((lean - look.rot) * 90 - look.spin * 7) * dt;
      look.rot += look.spin * dt;
    }
  }
  // through a portal: light at both ends, and the trail starts again where it came out
  for (const { ball, portal } of ev.warped) {
    const look = looks.get(ball.participant.id)!;
    look.trail = [];
    look.hitAt = ts;
    if (reduce) continue;
    const p = sim.portals[portal];
    const color = PORTAL_COLORS[portal % PORTAL_COLORS.length];
    for (const end of [p.from, p.to])
      for (let k = 0; k < 10 && sparks.length < 80; k++) {
        const a = (k / 10) * TAU + Math.random() * 0.4;
        const v = 110 + Math.random() * 120;
        sparks.push({
          x: end.x + Math.cos(a) * 14,
          y: end.y + Math.sin(a) * 14,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          t: 0,
          life: 0.45,
          color: k % 2 ? '#FFFFFF' : color,
          puff: false,
        });
      }
  }
  // shot off a boost pad: a green streak behind it
  if (!reduce)
    for (const b of ev.boosted)
      for (let k = 0; k < 5 && sparks.length < 80; k++)
        sparks.push({
          x: b.x + (Math.random() - 0.5) * 16,
          y: b.y - BALL_R,
          vx: -b.vx * 0.25 + (Math.random() - 0.5) * 60,
          vy: -b.vy * 0.25,
          t: 0,
          life: 0.3,
          color: k % 2 ? '#FFFFFF' : padColor(true),
          puff: false,
        });
  // a stuck ball was nudged: dust under it
  for (const b of ev.kicked)
    for (let k = 0; k < 6; k++)
      sparks.push({
        x: b.x + (Math.random() - 0.5) * 14,
        y: b.y + BALL_R,
        vx: (Math.random() - 0.5) * 90,
        vy: 30 + Math.random() * 40,
        t: 0,
        life: 0.5,
        color: '#E9E4F5',
        puff: true,
      });
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i];
    s.t += dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (!s.puff) s.vy += 500 * dt;
    if (s.t > s.life) sparks.splice(i, 1);
  }
}

// ---------- drawing ----------

export interface Cam {
  /** screen px per course unit */
  S: number;
  /** Course point at the canvas's top left */
  x: number;
  y: number;
}

export interface DrawOpts {
  ts: number;
  /** Balls at the bet ranks now (or the ones found holding them) */
  danger: ReadonlySet<string>;
  /** Contenders in the deciding moment: ringed, everyone else dimmed */
  focus: ReadonlySet<string>;
  /** Ball drawn where it crossed (not in its pocket) while the photo is checked */
  photoId: string;
  leaderId: string;
  /** Pockets that pay: `[first, last]` */
  bet: [number, number];
  /** Side walls of the machine, in course units: left, right */
  walls: [number, number];
  /** Name tag size in screen px; 0 draws none */
  tagPx: number;
  sign: string;
}

type Ctx = CanvasRenderingContext2D;
/** What every part needs: the course window on screen, `y0` to `y1` */
interface Frame {
  ctx: Ctx;
  scene: Scene;
  sim: MarbleSimulation;
  opts: DrawOpts;
  y0: number;
  y1: number;
  seen: (y: number, pad: number) => boolean;
}

const text = (ctx: Ctx, s: string, x: number, y: number, px: number, fill: string, outline?: string) => {
  ctx.font = `900 ${px}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (outline) {
    ctx.lineWidth = px * 0.2;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = outline;
    ctx.strokeText(s, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(s, x, y);
};

/** Each section in its own color, fading into the next */
function drawBoard({ ctx, sim, y0, y1, seen }: Frame) {
  sim.sections.forEach((s, i) => {
    const from = i === 0 ? TOP : s.y0;
    const to = i === sim.sections.length - 1 ? Math.max(y1, s.y1) : s.y1;
    if (to < y0 || from > y1) return;
    const g = ctx.createLinearGradient(0, s.y0, 0, s.y1);
    g.addColorStop(0, paletteAt(i).board);
    g.addColorStop(0.6, paletteAt(i).board);
    g.addColorStop(1, paletteAt(i + 1).board);
    ctx.fillStyle = g;
    ctx.fillRect(0, from, WORLD_W, to - from + 0.6);
    const mid = (s.y0 + s.y1) / 2;
    const r = Math.min(230, (s.y1 - s.y0) * 0.62);
    if (seen(mid, r))
      ctx.drawImage(burst(paletteAt(i).accent, s.kind === 'bumpers'), WORLD_W / 2 - r, mid - r, r * 2, r * 2);
  });
  for (let y = TOP + Math.max(0, Math.floor((y0 - TOP) / WORLD_W)) * WORLD_W; y < y1; y += WORLD_W)
    ctx.drawImage(starfield(), 0, y, WORLD_W, WORLD_W);
}

/** The machine's name over the start */
function drawSign({ ctx, scene, opts, y0 }: Frame) {
  if (y0 > 0) return;
  const x = 10;
  const w = WORLD_W - 20;
  ctx.fillStyle = '#3A0D1E';
  ctx.fillRect(0, TOP, WORLD_W, 66);
  const g = ctx.createLinearGradient(0, TOP + 6, 0, TOP + 60);
  g.addColorStop(0, '#E5325B');
  g.addColorStop(1, '#8E1440');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x, TOP + 6, w, 54, 10);
  ctx.fill();
  text(ctx, opts.sign, WORLD_W / 2, TOP + 34, 32, '#FFE08A', '#4A0A22');
  const step = scene.reduce ? 0 : Math.floor(opts.ts / 220);
  for (let i = 0; i < 18; i++) {
    const bx = x + 12 + (i * (w - 24)) / 17;
    const lit = (i + step) % 2 === 0;
    const s = lit ? 11 : 8;
    const pic = bulb(lit ? '#FFC857' : '#B9772E', lit);
    ctx.drawImage(pic, bx - s, TOP + 8 - s, s * 2, s * 2);
    ctx.drawImage(pic, bx - s, TOP + 58 - s, s * 2, s * 2);
  }
}

/** Where finished ball number `order` (1-based) rests, and how large the pockets let it be */
function pocketOf(n: number, order: number) {
  const gap = Math.min(62, (WORLD_W - 8) / n);
  return { x: WORLD_W / 2 + (order - (n + 1) / 2) * gap, gap, r: Math.min(DRAW_R, gap / 2 - 1.2) };
}
const paysAt = ({ bet }: DrawOpts, k: number) => k >= bet[0] && k <= bet[1];

/** The finish line and the back of the pockets, one per rank; those that pay are rose */
function drawFinish({ ctx, sim, opts, y1 }: Frame) {
  const fy = sim.finishY;
  if (fy - 60 > y1) return;
  text(ctx, 'FINISH', WORLD_W / 2, fy - 22, 30, '#FFE08A', '#2B1030');
  for (let i = 0; i < WORLD_W / 10; i++) {
    ctx.fillStyle = i % 2 ? '#F8FAFC' : '#12092E';
    ctx.fillRect(i * 10, fy, 10, 7);
    ctx.fillStyle = i % 2 ? '#12092E' : '#F8FAFC';
    ctx.fillRect(i * 10, fy + 7, 10, 7);
  }
  ctx.fillStyle = '#150A30';
  ctx.fillRect(0, fy + 14, WORLD_W, Math.max(0, y1 - fy - 14));
  const n = sim.balls.length;
  for (let k = 1; k <= n; k++) {
    const { x, gap } = pocketOf(n, k);
    const pays = paysAt(opts, k);
    const g = ctx.createLinearGradient(0, fy + 26, 0, fy + 84);
    g.addColorStop(0, pays ? '#5E0F2C' : '#1D1446');
    g.addColorStop(1, pays ? '#F43F5E' : '#4B3FA0');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x - gap / 2 + 1, fy + 26, gap - 2, 60, [8, 8, 2, 2]);
    ctx.fill();
  }
}

/** The pockets' front lip, in front of the balls, with its rank */
function drawPocketLips({ ctx, sim, opts, y1 }: Frame) {
  const fy = sim.finishY;
  if (fy + 60 > y1) return;
  const n = sim.balls.length;
  for (let k = 1; k <= n; k++) {
    const { x, gap } = pocketOf(n, k);
    const pays = paysAt(opts, k);
    ctx.fillStyle = pays ? '#E11D48' : '#F0C35C';
    ctx.beginPath();
    ctx.roundRect(x - gap / 2 + 0.6, fy + 76, gap - 1.2, 22, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.fillRect(x - gap / 2 + 3, fy + 77, gap - 6, 2);
    text(ctx, String(k), x, fy + 88, Math.min(17, gap * 0.56), pays ? '#FFFFFF' : '#3A2108');
  }
}

/** A side wall of the machine, drawn outward from the course's edge (x = 0) */
function drawSide({ ctx, scene: { reduce }, opts: { ts }, y0, y1 }: Frame, width: number) {
  const top = Math.max(TOP, y0);
  const g = ctx.createLinearGradient(0, 0, width, 0);
  g.addColorStop(0, '#12092E');
  g.addColorStop(Math.min(0.5, 10 / width), '#4A1C63');
  g.addColorStop(0.75, '#2C1150');
  g.addColorStop(1, '#170A30');
  ctx.fillStyle = g;
  ctx.fillRect(0, top, width, y1 - top);

  // a column of chasing bulbs
  const step = reduce ? 0 : Math.floor(ts / 130);
  const bulbX = Math.min(15, width * 0.62);
  const size = Math.min(13, width * 0.9);
  for (let i = Math.ceil((top - 8) / 24); i * 24 < y1 + 8; i++) {
    const lit = (((i - step) % 4) + 4) % 4 === 0;
    const s = lit ? size * 1.5 : size;
    ctx.drawImage(bulb(lit ? '#FFC857' : '#B9772E', lit), bulbX - s, i * 24 - s, s * 2, s * 2);
  }

  const inner = 27;
  const room = width - inner - 5;
  if (room > 12) {
    const mid = inner + room / 2;
    const w = Math.min(19, room * 0.36);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // a lantern or a neon star, with arrows running down to the next one
    for (let i = Math.floor((top - 60) / 190); i * 190 < y1 + 60; i++) {
      const y = i * 190;
      if (y < TOP + 30) continue;
      const s = Math.min(38, room * 0.7);
      const p = paletteAt(i);
      ctx.drawImage(i % 2 ? lantern() : neonStar(p.accent), mid - s, y - s, s * 2, s * 2);
      for (let k = 0; k < 4; k++) {
        const cy = y + 62 + k * 22;
        ctx.globalAlpha = reduce || (((k - Math.floor(ts / 160)) % 4) + 4) % 4 === 0 ? 1 : 0.32;
        for (const [lw, color] of [
          [w * 0.42, p.accent],
          [w * 0.14, '#FFFFFF'],
        ] as const) {
          ctx.beginPath();
          ctx.moveTo(mid - w, cy - w * 0.45);
          ctx.lineTo(mid, cy + w * 0.45);
          ctx.lineTo(mid + w, cy - w * 0.45);
          ctx.lineWidth = lw;
          ctx.strokeStyle = color;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
    // a neon tube along the outer edge
    for (const [x, w2, c] of [
      [width - 6, 6, '#FF5FB155'],
      [width - 4.6, 3.2, '#FF8CCB'],
      [width - 3.6, 1.2, '#FFFFFF'],
    ] as const) {
      ctx.fillStyle = c;
      ctx.fillRect(x, top, w2, y1 - top);
    }
  }

  // the chromed rail the balls bounce off
  const rail = Math.min(7, width);
  for (const [x, w, c] of [
    [-1, rail + 1, '#20143F'],
    [0, rail - 1, '#8E9AD6'],
    [rail * 0.22, rail * 0.3, '#FFFFFF'],
    [rail * 0.66, rail * 0.2, '#4D4F95'],
  ] as const) {
    ctx.fillStyle = c;
    ctx.fillRect(x, top, w, y1 - top);
  }
}

function drawSides(f: Frame) {
  const { ctx, opts } = f;
  ctx.save();
  ctx.scale(-1, 1);
  drawSide(f, opts.walls[0]);
  ctx.restore();
  ctx.save();
  ctx.translate(WORLD_W, 0);
  drawSide(f, opts.walls[1]);
  ctx.restore();
}

function drawSpinners({ ctx, scene, sim, seen }: Frame) {
  const thick = BAR_HALF * 2;
  sim.spinners.forEach((sp, i) => {
    const half = sp.len / 2;
    if (!seen(sp.cy, half + 20)) return;
    const dir = Math.sign(sp.omega);
    // the sweep: a faint disc, and light trailing each tip
    disc(ctx, sp.cx, sp.cy, half + BAR_HALF);
    ctx.fillStyle = 'rgba(255, 216, 77, 0.07)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 216, 77, 0.4)';
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = SPINNER;
    for (let arm = 0; arm < sp.arms * 2; arm++)
      for (let k = 0; k < 4; k++) {
        const a = sp.angle + (arm * Math.PI) / sp.arms - dir * k * 0.16;
        ctx.beginPath();
        ctx.arc(sp.cx, sp.cy, half - 2, a, a - dir * 0.16, dir > 0);
        ctx.globalAlpha = 0.6 - k * 0.14;
        ctx.stroke();
      }
    ctx.globalAlpha = 1;
    for (let arm = 0; arm < sp.arms; arm++) {
      const a = sp.angle + (arm * Math.PI) / 2;
      ctx.save();
      ctx.translate(sp.cx + 3, sp.cy + 7);
      ctx.rotate(a);
      ctx.fillStyle = 'rgba(6, 3, 20, 0.4)';
      ctx.fillRect(-half, -thick / 2, sp.len, thick);
      ctx.restore();
    }
    for (let arm = 0; arm < sp.arms; arm++) {
      ctx.save();
      ctx.translate(sp.cx, sp.cy);
      ctx.rotate(sp.angle + (arm * Math.PI) / 2);
      drawArm(ctx, sp.len + 4, thick, SPINNER);
      ctx.restore();
    }
    const hub = 17;
    ctx.drawImage(bumper(scene.spinAccent[i], false), sp.cx - hub, sp.cy - hub, hub * 2, hub * 2);
  });
}

/** Swirl portals: the mouth turns one way, the way out the other, both in the portal's color; they flare when used */
function drawPortals({ ctx, scene, sim, opts: { ts }, seen }: Frame) {
  const turn = scene.reduce ? 0 : ts / 420;
  sim.portals.forEach((p, i) => {
    const color = PORTAL_COLORS[i % PORTAL_COLORS.length];
    const flare = Math.max(0, 1 - p.glow / 0.6);
    for (const [end, out] of [
      [p.from, false],
      [p.to, true],
    ] as const) {
      if (!seen(end.y, PORTAL_PULL)) continue;
      if (!out) {
        // how far it pulls
        ctx.globalAlpha = 0.28;
        ctx.drawImage(glow(color), end.x - PORTAL_PULL, end.y - PORTAL_PULL, PORTAL_PULL * 2, PORTAL_PULL * 2);
        ctx.globalAlpha = 1;
      }
      const r = WELL * (1 + flare * 0.35) * 1.65;
      ctx.save();
      ctx.translate(end.x, end.y);
      ctx.rotate(out ? -turn : turn);
      ctx.drawImage(swirl(color, out), -r, -r, r * 2, r * 2);
      ctx.restore();
    }
  });
}

/** Speed pads: green ones shoot a ball along their arrows, orange ones hold it back (arrows against the fall) */
function drawPads({ ctx, scene, sim, opts: { ts }, seen }: Frame) {
  const step = scene.reduce ? 0 : Math.floor(ts / 140);
  for (const p of sim.pads) {
    if (!seen(p.y, 40)) continue;
    const hot = Math.max(0, 1 - p.glow / 0.35);
    const { w, h } = p;
    if (hot > 0) {
      ctx.globalAlpha = 0.5 * hot;
      ctx.drawImage(glow(padColor(p.boost)), p.x - w * 0.7, p.y - h * 1.6, w * 1.4, h * 3.2);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(pad(p.boost), p.x - w / 2, p.y - h / 2, w, h);
    // chevrons: down on a boost, up (against the fall) on a slow pad
    const dy = p.boost ? 1 : -1;
    const s = h * 0.3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let k = 0; k < 3; k++) {
      const cx = p.x + (k - 1) * p.w * 0.28;
      const lit = scene.reduce || ((((p.boost ? k : -k) - step) % 3) + 3) % 3 === 0;
      ctx.globalAlpha = lit ? 1 : 0.45;
      for (const [lw, c] of [
        [5, padColor(p.boost)],
        [2, '#FFFFFF'],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(cx - s, p.y - dy * s * 0.6);
        ctx.lineTo(cx, p.y + dy * s * 0.6);
        ctx.lineTo(cx + s, p.y - dy * s * 0.6);
        ctx.lineWidth = lw;
        ctx.strokeStyle = c;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
}

function drawPegs({ ctx, scene, sim, opts: { ts }, seen }: Frame) {
  sim.pegs.forEach((p, i) => {
    if (!seen(p.y, 60)) return;
    const accent = scene.pegAccent[i];
    const lit = Math.max(0, 1 - (ts - scene.pegHit[i]) / PEG_LIT);
    if (!p.bumper) {
      const s = p.r / BULB + 3;
      ctx.drawImage(bulb(accent, false), p.x - s, p.y - s, s * 2, s * 2);
      if (lit > 0) {
        const q = s * (1.25 + lit * 0.7);
        ctx.globalAlpha = lit;
        ctx.drawImage(bulb(accent, true), p.x - q, p.y - q, q * 2, q * 2);
        ctx.globalAlpha = 1;
      }
      return;
    }
    const h = p.r * (2 + lit * 0.9);
    ctx.globalAlpha = 0.35 + 0.65 * lit;
    ctx.drawImage(glow(accent), p.x - h, p.y - h, h * 2, h * 2);
    ctx.globalAlpha = 0.35;
    disc(ctx, p.x + 3, p.y + 7, p.r);
    ctx.fillStyle = '#06031A';
    ctx.fill();
    ctx.globalAlpha = 1;
    const r = p.r * (1.06 + (scene.reduce ? 0 : 0.16 * lit * lit));
    ctx.drawImage(bumper(accent, lit > 0), p.x - r, p.y - r, r * 2, r * 2);
    if (lit > 0 && !scene.reduce) {
      ctx.globalAlpha = lit;
      disc(ctx, p.x, p.y, p.r + (1 - lit) * 30);
      ctx.lineWidth = 4 * lit + 0.5;
      ctx.strokeStyle = '#FFF1B8';
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  });
}

/** A light trail: three nested tapers, brighter toward the ball */
function drawTrail(ctx: Ctx, pts: { x: number; y: number }[], color: string, alpha: number) {
  const n = pts.length;
  if (n < 3) return;
  for (const [from, wide, a, c] of [
    [0, 0.95, 0.3, color],
    [0.3, 0.7, 0.45, color],
    [0.6, 0.4, 0.6, '#FFFFFF'],
  ] as const) {
    const i0 = Math.floor(from * (n - 1));
    const back: [number, number][] = [];
    ctx.beginPath();
    for (let i = i0; i < n; i++) {
      const p = pts[Math.max(0, i - 1)];
      const q = pts[Math.min(n - 1, i + 1)];
      const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const w = (DRAW_R * wide * (i - i0)) / Math.max(1, n - 1 - i0);
      const nx = (-(q.y - p.y) / d) * w;
      const ny = ((q.x - p.x) / d) * w;
      ctx.lineTo(pts[i].x + nx, pts[i].y + ny);
      back.push([pts[i].x - nx, pts[i].y - ny]);
    }
    for (let i = back.length - 1; i >= 0; i--) ctx.lineTo(back[i][0], back[i][1]);
    ctx.closePath();
    ctx.globalAlpha = alpha * a;
    ctx.fillStyle = c;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawCrown(ctx: Ctx, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x - s, y);
  ctx.lineTo(x - s * 1.15, y - s * 1.1);
  ctx.lineTo(x - s * 0.5, y - s * 0.6);
  ctx.lineTo(x, y - s * 1.45);
  ctx.lineTo(x + s * 0.5, y - s * 0.6);
  ctx.lineTo(x + s * 1.15, y - s * 1.1);
  ctx.lineTo(x + s, y);
  ctx.closePath();
  ctx.fillStyle = '#FFD24A';
  ctx.fill();
  ctx.lineWidth = s * 0.2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#6E420C';
  ctx.stroke();
}

interface Placed {
  b: Ball;
  id: string;
  x: number;
  y: number;
  r: number;
  /** In its pocket, or on its way there */
  resting: boolean;
}

/** Balls on the course where they are, finished ones in their pockets; contenders last, so they draw on top */
function placeBalls({ scene, sim, opts: { ts, focus, photoId } }: Frame): Placed[] {
  const n = sim.balls.length;
  const order = focus.size
    ? [...sim.balls].sort((a, b) => Number(focus.has(a.participant.id)) - Number(focus.has(b.participant.id)))
    : sim.balls;
  return order.map((b) => {
    const id = b.participant.id;
    const look = scene.looks.get(id)!;
    const resting = b.finished && !!b.finishOrder && id !== photoId && !(photoId && focus.has(id));
    if (!resting) return { b, id, x: b.x, y: b.y, r: DRAW_R, resting };
    look.settle ??= { t: ts, x: b.x, y: b.y };
    const from = look.settle;
    const k = scene.reduce ? 1 : Math.min(1, (ts - from.t) / 380);
    const p = pocketOf(n, b.finishOrder!);
    return {
      b,
      id,
      x: from.x + (p.x - from.x) * k,
      y: from.y + (sim.finishY + 58 - from.y) * k - Math.sin(k * Math.PI) * 14,
      r: DRAW_R + (p.r - DRAW_R) * k,
      resting,
    };
  });
}

function drawBalls({ ctx, scene, opts, seen }: Frame, placed: Placed[]) {
  const { ts, focus, danger, leaderId } = opts;
  const climax = focus.size > 0;
  for (const { b, id, resting } of placed) {
    if (resting || !seen(b.y, 250)) continue;
    const alpha = climax && !focus.has(id) ? 0.3 : 1;
    drawTrail(ctx, scene.looks.get(id)!.trail, colorOf(b.participant).solid, alpha);
  }
  for (const { b, x, y, r, id, resting } of placed) {
    if (!seen(y, 60)) continue;
    const look = scene.looks.get(id)!;
    const isFocus = focus.has(id);
    const isDanger = danger.has(id);
    // slipping through what held it (engine `ghostTo`): see-through for that moment
    const fade = (climax && !isFocus ? 0.4 : 1) * (b.y < b.ghostTo ? 0.55 : 1);
    ctx.globalAlpha = 0.4 * fade;
    disc(ctx, x + 3, y + 6, r);
    ctx.fillStyle = '#06031A';
    ctx.fill();
    const ring = isFocus ? '#FFD24A' : isDanger ? '#FF4D6D' : '';
    if (ring) {
      const h = r * (scene.reduce ? 1.9 : 1.85 + 0.2 * Math.sin(ts / 100));
      ctx.globalAlpha = 0.9 * fade;
      ctx.drawImage(glow(ring), x - h, y - h, h * 2, h * 2);
    }
    ctx.globalAlpha = fade;
    let mood: Mood = 'normal';
    if (resting) mood = isDanger ? 'sweat' : 'happy';
    else if (ts - look.hitAt < 650) mood = 'dizzy';
    else if (isFocus) mood = 'shock';
    else if (isDanger) mood = 'sweat';
    else if (id === leaderId) mood = 'happy';
    const pic = scene.art.get(artKey(id, mood)) ?? scene.art.get(artKey(id, 'normal'));
    if (pic) {
      const q = r / BALL_FILL;
      ctx.save();
      ctx.translate(x, y);
      if (!resting) ctx.rotate(look.rot);
      ctx.drawImage(pic, -q, -q, q * 2, q * 2);
      ctx.restore();
    }
    ctx.drawImage(gloss(), x - r, y - r, r * 2, r * 2);
    if (ring) {
      disc(ctx, x, y, r + 1);
      ctx.lineWidth = 3;
      ctx.strokeStyle = ring;
      ctx.stroke();
    }
    if (id === leaderId && !b.finished) drawCrown(ctx, x, y - r + 1, r * 0.42);
  }
  ctx.globalAlpha = 1;
}

/** Neon rails, in front of the balls they carry; a bulb on the free end */
function drawRails({ ctx, scene, sim, y0, y1 }: Frame) {
  ctx.lineCap = 'round';
  sim.walls.forEach((w, i) => {
    if (Math.max(w.y1, w.y2) < y0 - 20 || Math.min(w.y1, w.y2) > y1 + 20) return;
    const accent = scene.wallAccent[i];
    for (const [dy, lw, c] of [
      [7, 8, 'rgba(6, 3, 26, 0.35)'],
      [1, 17, `${accent}2E`],
      [1, 9, '#20143F'],
      [0.5, 6.5, accent],
      [-0.6, 2, '#FFFFFF'],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1 + dy);
      ctx.lineTo(w.x2, w.y2 + dy);
      ctx.lineWidth = lw;
      ctx.strokeStyle = c;
      ctx.stroke();
    }
    ctx.drawImage(bulb(accent, true), w.x2 - 14, w.y2 - 14, 28, 28);
  });
}

function drawSparks({ ctx, scene }: Frame) {
  for (const s of scene.sparks) {
    ctx.globalAlpha = 1 - s.t / s.life;
    if (s.puff) {
      disc(ctx, s.x, s.y, 4 + (s.t / s.life) * 7);
      ctx.fillStyle = s.color;
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.045, s.y - s.vy * 0.045);
      ctx.lineWidth = 3;
      ctx.strokeStyle = s.color;
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

/** Name tags under the balls: who matters first, the rest where there is room */
function drawTags({ ctx, scene, opts, seen }: Frame, placed: Placed[], size: number) {
  const { focus, danger, leaderId } = opts;
  const h = size * 1.36;
  const weight = (id: string) => (focus.has(id) ? 0 : danger.has(id) ? 1 : id === leaderId ? 2 : 3);
  const taken: [number, number, number, number][] = [];
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { b, x, y, r, id, resting } of [...placed].sort((p, q) => weight(p.id) - weight(q.id))) {
    if (resting || !seen(y, 40)) continue;
    const look = scene.looks.get(id)!;
    if (!look.tagWidth) look.tagWidth = ctx.measureText(b.participant.name).width / size;
    const w = look.tagWidth * size + size * 0.75;
    const tx = Math.max(w / 2, Math.min(WORLD_W - w / 2, x));
    const ty = y + r + 3;
    const free = !taken.some(([a, c, d, e]) => tx - w / 2 < d && tx + w / 2 > a && ty < e && ty + h > c);
    const show = free && (!focus.size || focus.has(id));
    if (show) taken.push([tx - w / 2, ty, tx + w / 2, ty + h]);
    look.tag += ((show ? 1 : 0) - look.tag) * (scene.reduce ? 1 : 0.25);
    if (look.tag < 0.05) continue;
    const k = weight(id);
    const gold = k === 0 || k === 2;
    ctx.globalAlpha = look.tag;
    ctx.fillStyle = gold ? '#FBBF24' : k === 1 ? '#E11D48' : 'rgba(10, 5, 28, 0.86)';
    ctx.beginPath();
    ctx.roundRect(tx - w / 2, ty, w, h, h * 0.32);
    ctx.fill();
    ctx.fillStyle = gold ? '#2A1A04' : '#FFFFFF';
    ctx.fillText(b.participant.name, tx, ty + h * 0.54);
  }
  ctx.globalAlpha = 1;
}

export function drawScene(
  ctx: Ctx,
  scene: Scene,
  sim: MarbleSimulation,
  cam: Cam,
  cw: number,
  ch: number,
  opts: DrawOpts,
) {
  const { S } = cam;
  const y0 = cam.y;
  const y1 = cam.y + ch / S;
  const f: Frame = { ctx, scene, sim, opts, y0, y1, seen: (y, pad) => y > y0 - pad && y < y1 + pad };
  ctx.clearRect(0, 0, cw, ch);
  ctx.save();
  ctx.scale(S, S);
  ctx.translate(-cam.x, -cam.y);
  drawBoard(f);
  drawSign(f);
  drawFinish(f);
  drawSides(f);
  drawPads(f);
  drawPortals(f);
  drawSpinners(f);
  drawPegs(f);
  if (scene.gate > 0.01) {
    // the gate under the start drops away at GO
    ctx.globalAlpha = scene.gate;
    drawBar(ctx, 0, 40 + DRAW_R + 4 + (1 - scene.gate) * 24, WORLD_W, 10);
    ctx.globalAlpha = 1;
  }
  if (scene.dim > 0.01) {
    ctx.fillStyle = `rgba(8, 3, 24, ${0.5 * scene.dim})`;
    const top = Math.max(TOP, y0);
    ctx.fillRect(-opts.walls[0], top, opts.walls[0] + WORLD_W + opts.walls[1], y1 - top);
  }
  const placed = placeBalls(f);
  drawBalls(f, placed);
  drawRails(f);
  drawPocketLips(f);
  drawSparks(f);
  if (opts.tagPx > 0) drawTags(f, placed, opts.tagPx / S);
  ctx.restore();
}
