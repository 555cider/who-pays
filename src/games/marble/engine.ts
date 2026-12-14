import { Participant, GameResult } from '../../types';
import { rand, randRange, Rng, shuffle } from '../../utils/random';

/**
 * Marble drop simulation: every participant is a ball rolling down an obstacle course (pegs, bumpers, spinning bars,
 * swirl portals, speed pads, funnels, ramps). Every course has each kind of section once, in a new order, and a moving
 * part in every stretch the camera can show. Order of reaching the finish line is the ranking. Pure TS, no DOM —
 * rendered by MarbleView on a canvas.
 */

export const WORLD_W = 420;
export const BALL_R = 12;
const GRAVITY = 900;
const MAX_SPEED = 820;
const SUBSTEPS = 4;
const WALL_THICK = 6;
/** Half the thickness of a spinning bar */
export const BAR_HALF = 7;
const MAX_SECONDS = 40;
/** A portal swallows a ball whose centre comes this close, and draws in the ones within `PORTAL_PULL` */
export const PORTAL_R = 16;
export const PORTAL_PULL = 66;
/** Round time after which a ball held in one spot slips through at once */
const LATE = 18;
/** Fastest a bumper or a bar throws a ball upward: higher, it falls back into them for long */
const THROW_UP = 420;
/** Speed a boost pad shoots a ball down at */
const BOOST_SPEED = 640;

export interface Peg {
  x: number;
  y: number;
  r: number;
  bumper: boolean;
  /** seconds since last hit (for glow) */
  glow: number;
}

export interface Wall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Spinner {
  cx: number;
  cy: number;
  len: number;
  angle: number;
  omega: number;
  /** 1: one bar, 2: a cross of two */
  arms: 1 | 2;
}

/** One-way swirl: a ball drawn into `from` comes out of `to`, once per ball */
export interface Portal {
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** seconds since a ball last went through (for glow) */
  glow: number;
}

/** A flat strip on the board the balls pass over: a boost shoots them downward, a slow one holds them back */
export interface Pad {
  x: number;
  y: number;
  w: number;
  h: number;
  boost: boolean;
  /** seconds since a ball last crossed it (for glow) */
  glow: number;
}

export interface Ball {
  participant: Participant;
  x: number;
  y: number;
  vx: number;
  vy: number;
  finished: boolean;
  finishOrder?: number;
  finishTime?: number;
  bestY: number;
  stuckFor: number;
  /** Bumper hits so far: each one throws it less, so nobody bounces among the bumpers for half a minute */
  bumps: number;
  /** Portals already taken (bit per portal): each takes a ball once, so nobody loops */
  portals: number;
  /** Nudges in a row without getting clear */
  kicks: number;
  /** Passes through pegs, bumpers and bars until it gets this deep: a ball nudged twice in one spot slips past what holds it */
  ghostTo: number;
  trail: { x: number; y: number }[];
}

export type SectionKind = 'pegs' | 'bumpers' | 'spinners' | 'portals' | 'pads' | 'shelves' | 'funnel';
export const SECTION_KINDS: readonly SectionKind[] = [
  'pegs',
  'bumpers',
  'spinners',
  'portals',
  'pads',
  'shelves',
  'funnel',
];

export interface Section {
  kind: SectionKind;
  y0: number;
  y1: number;
}

export interface MarbleEvents {
  bumperHits: number;
  newlyFinished: Ball[];
  kicked: Ball[];
  /** Balls that went through a portal this step, and which */
  warped: { ball: Ball; portal: number }[];
  /** Balls a boost pad shot off */
  boosted: Ball[];
}

/** Section heights (course units) */
const HEIGHT: Record<SectionKind, number> = {
  pegs: 220,
  bumpers: 290,
  spinners: 300,
  portals: 300,
  pads: 280,
  shelves: 290,
  funnel: 250,
};

/** Distance from a point to a rail */
function segmentDistance(x: number, y: number, w: Wall) {
  const ex = w.x2 - w.x1;
  const ey = w.y2 - w.y1;
  const t = Math.max(0, Math.min(1, ((x - w.x1) * ex + (y - w.y1) * ey) / (ex * ex + ey * ey)));
  return Math.hypot(x - w.x1 - ex * t, y - w.y1 - ey * t);
}

export class MarbleSimulation {
  public balls: Ball[];
  public pegs: Peg[] = [];
  public walls: Wall[] = [];
  public spinners: Spinner[] = [];
  public portals: Portal[] = [];
  public pads: Pad[] = [];
  public sections: Section[] = [];
  public finishY = 0;
  public elapsed = 0;
  public isFinished = false;
  private nextOrder = 1;
  /** Where each spinner's section wants it, before `placeSpinners` */
  private wish: number[] = [];

  constructor(
    participants: Participant[],
    private readonly rng: Rng = rand,
  ) {
    this.buildCourse();
    const order = shuffle(participants, this.rng);
    const perRow = Math.max(1, Math.min(order.length, 12));
    const gap = (WORLD_W - 40) / perRow;
    this.balls = order.map((p, i) => {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      return {
        participant: p,
        x: 20 + gap * (col + 0.5) + randRange(-3, 3, this.rng),
        y: 40 - row * 30,
        vx: randRange(-40, 40, this.rng),
        vy: randRange(0, 40, this.rng),
        finished: false,
        bestY: 40 - row * 30,
        stuckFor: 0,
        bumps: 0,
        portals: 0,
        kicks: 0,
        ghostTo: 0,
        trail: [],
      };
    });
  }

  // ---------- course generation ----------

  private buildCourse() {
    let y = 110;
    // pegs open the course; every other kind comes once, in a new order
    const middle = shuffle(
      SECTION_KINDS.filter((k) => k !== 'pegs'),
      this.rng,
    );
    for (const kind of ['pegs', ...middle] as SectionKind[]) {
      const h = HEIGHT[kind];
      this.sections.push({ kind, y0: y, y1: y + h });
      this.addSection(kind, y, h);
      y += h;
    }
    // Final pegs + funnel toward the finish line
    this.sections.push({ kind: 'pegs', y0: y, y1: y + 200 });
    this.addSpinner(y + 100, randRange(110, 140, this.rng));
    this.addPegs(y, 200);
    y += 200;
    this.sections.push({ kind: 'funnel', y0: y, y1: y + 200 });
    this.addFunnel(y, 200, WORLD_W / 2, 92);
    y += 260;
    this.finishY = y;
    this.placeSpinners();
    // a spinner reaching over a section's edge sweeps the pegs there away too; a peg by a rail would wedge a ball
    this.pegs = this.pegs.filter(
      (p) =>
        this.clearOfSpinners(p.x, p.y, p.r) &&
        this.walls.every((w) => segmentDistance(p.x, p.y, w) > p.r + WALL_THICK / 2 + BALL_R * 2 + 2),
    );
  }

  /**
   * Moves each spinner sideways from where its section wants it (or shortens it) until its sweep keeps a ball's width
   * from every rail and from the spinners before it: a bar sweeping close to a rail bats a ball against it again and again.
   */
  private placeSpinners() {
    const reach = (s: Spinner) => s.len / 2 + BAR_HALF;
    const placed: Spinner[] = [];
    const free = (s: Spinner) =>
      this.walls.every((w) => segmentDistance(s.cx, s.cy, w) >= reach(s) + WALL_THICK / 2 + BALL_R * 2 + 2) &&
      placed.every((o) => Math.hypot(o.cx - s.cx, o.cy - s.cy) >= reach(o) + reach(s) + BALL_R * 2 + 2);
    this.spinners.forEach((s, i) => {
      const want = this.wish[i];
      // sideways first, then shorter, then a little up or down; one that fits nowhere is left out
      for (const dy of [0, 20, -20, 40, -40])
        for (const len of [s.len, s.len - 20, s.len - 40]) {
          const room = len / 2 + BALL_R * 2 + 16;
          const xs: number[] = [];
          for (let x = room; x <= WORLD_W - room; x += 5) xs.push(x);
          xs.sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
          const at = xs.find((x) => free({ ...s, cx: x, cy: s.cy + dy, len }));
          if (at !== undefined) {
            placed.push(Object.assign(s, { cx: at, cy: s.cy + dy, len }));
            return;
          }
        }
    });
    this.spinners = placed;
  }

  private addSection(kind: SectionKind, y: number, h: number) {
    if (kind === 'pegs') {
      this.addSpinner(y + h * 0.55, randRange(130, 160, this.rng));
      this.addPegs(y, h);
    } else if (kind === 'bumpers') this.addBumpers(y, h);
    else if (kind === 'spinners') this.addSpinners(y, h);
    else if (kind === 'portals') this.addPortals(y, h);
    else if (kind === 'pads') this.addPads(y, h);
    else if (kind === 'funnel') {
      // a bar turns under the neck and throws each ball one way or the other
      const gx = randRange(140, WORLD_W - 140, this.rng);
      this.addFunnel(y, h - 120, gx, randRange(66, 80, this.rng));
      this.addSpinner(y + h - 30, 110, gx);
    } else this.addShelves(y, h);
  }

  /** A spinning bar centred at `cy`, far enough from the side walls for a ball to pass its tips */
  private addSpinner(cy: number, len: number, x?: number, arms: 1 | 2 = 1) {
    const room = len / 2 + BALL_R * 2 + 16;
    const cx = Math.max(room, Math.min(WORLD_W - room, x ?? randRange(room, WORLD_W - room, this.rng)));
    this.wish.push(cx);
    this.spinners.push({
      cx,
      cy,
      len,
      angle: this.rng() * Math.PI,
      omega: (this.rng() < 0.5 ? -1 : 1) * randRange(1.6, 2.6, this.rng),
      arms,
    });
  }

  /** Is (x, y) clear of the spinners' sweep, with room for a ball between? */
  private clearOfSpinners(x: number, y: number, r: number) {
    return this.spinners.every((s) => Math.hypot(x - s.cx, y - s.cy) > s.len / 2 + BAR_HALF + r + BALL_R * 2 + 2);
  }

  private addPegs(y0: number, h: number, rowGap = 52, colGap = 50, clear = (_x: number, _y: number) => true) {
    const rows = Math.floor(h / rowGap);
    const offset = randRange(0, colGap, this.rng);
    // a ball must fit between the wall and the last peg, or it sits there
    const edge = 5 + BALL_R * 2 + 1;
    for (let r = 0; r < rows; r++) {
      const shift = (r % 2) * (colGap / 2) + offset;
      const y = y0 + 22 + r * rowGap;
      for (let x = shift; x < WORLD_W; x += colGap) {
        if (x < edge || x > WORLD_W - edge) continue;
        if (!clear(x, y)) continue;
        this.pegs.push({ x, y, r: 5, bumper: false, glow: 9 });
      }
    }
  }

  private addBumpers(y0: number, h: number) {
    this.addSpinner(y0 + h / 2, randRange(120, 150, this.rng));
    const count = 4 + Math.floor(this.rng() * 2);
    const placed: Peg[] = [];
    for (let tries = 0; placed.length < count && tries < 300; tries++) {
      const r = randRange(18, 26, this.rng);
      const x = randRange(40 + r, WORLD_W - 40 - r, this.rng);
      const y = randRange(y0 + 40, y0 + h - 40, this.rng);
      // keep gaps wide enough for a ball so bumpers can't trap anyone, and out of reach under a rail's end: one would
      // throw a ball back onto the rail, again and again
      const ok =
        placed.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + r + BALL_R * 2 + 24) &&
        this.walls.every((w) => segmentDistance(x, y, w) > r + 110);
      if (ok && this.clearOfSpinners(x, y, r)) placed.push({ x, y, r, bumper: true, glow: 9 });
    }
    this.pegs.push(...placed);
  }

  private addSpinners(y0: number, h: number) {
    // a big cross to one side, a long bar above and below it on the other, so their sweeps don't meet
    const crossLeft = this.rng() < 0.5;
    this.addSpinner(y0 + h / 2, randRange(140, 160, this.rng), crossLeft ? 0 : WORLD_W, 2);
    for (const cy of [y0 + 70, y0 + h - 70])
      this.addSpinner(cy, randRange(120, 140, this.rng), crossLeft ? WORLD_W : 0);
  }

  /**
   * Two swirls on one side send a ball across: the upper one down to the bottom of the section (a shortcut), the lower
   * one back up to its top (a setback). Sparse pegs scatter the balls among them.
   */
  private addPortals(y0: number, h: number) {
    const left = this.rng() < 0.5;
    const near = (x: number) => (left ? x : WORLD_W - x);
    const pairs = [
      {
        from: { x: near(randRange(95, 125, this.rng)), y: y0 + 70 },
        to: { x: near(randRange(295, 325, this.rng)), y: y0 + h - 50 },
      },
      {
        from: { x: near(randRange(105, 135, this.rng)), y: y0 + h - 95 },
        to: { x: near(randRange(285, 315, this.rng)), y: y0 + 60 },
      },
    ];
    for (const p of pairs) this.portals.push({ ...p, glow: 9 });
    const ends = pairs.flatMap((p) => [p.from, p.to]);
    this.addPegs(y0, h, 64, 64, (x, y) => ends.every((e) => Math.hypot(x - e.x, y - e.y) > PORTAL_R + BALL_R * 2 + 14));
  }

  /** Boost and slow strips in two rows, swapped sides, with a spinner between */
  private addPads(y0: number, h: number) {
    this.addSpinner(y0 + h / 2, randRange(110, 130, this.rng));
    const boostLeft = this.rng() < 0.5;
    const rows = [y0 + 50, y0 + h - 45];
    rows.forEach((y, row) => {
      for (const left of [true, false]) {
        const x = (left ? 0.27 : 0.73) * WORLD_W + randRange(-16, 16, this.rng);
        const boost = (left === boostLeft) !== (row === 1);
        this.pads.push({ x, y, w: 104, h: 30, boost, glow: 9 });
      }
    });
    this.addPegs(y0, h, 60, 62, (x, y) =>
      this.pads.every((p) => Math.abs(x - p.x) > p.w / 2 + 12 || Math.abs(y - p.y) > p.h / 2 + 14),
    );
  }

  private addFunnel(y0: number, h: number, gx: number, gap: number) {
    this.walls.push({ x1: 0, y1: y0, x2: gx - gap / 2, y2: y0 + h });
    this.walls.push({ x1: WORLD_W, y1: y0, x2: gx + gap / 2, y2: y0 + h });
  }

  /** Two ramps in a zigzag, a spinning bar below the first */
  private addShelves(y0: number, h: number) {
    const startLeft = this.rng() < 0.5;
    for (let i = 0; i < 2; i++) {
      const fromLeft = (i % 2 === 0) === startLeft;
      const len = WORLD_W * randRange(0.55, 0.6, this.rng);
      const y = y0 + 30 + i * 125;
      const drop = randRange(110, 125, this.rng);
      if (fromLeft) this.walls.push({ x1: 0, y1: y, x2: len, y2: y + drop });
      else this.walls.push({ x1: WORLD_W, y1: y, x2: WORLD_W - len, y2: y + drop });
    }
    // under the first ramp, beside where the second one lets the balls off
    this.addSpinner(y0 + h - 80, 104, startLeft ? 0 : WORLD_W);
  }

  // ---------- physics ----------

  public update(dtIn: number): MarbleEvents {
    const events: MarbleEvents = { bumperHits: 0, newlyFinished: [], kicked: [], warped: [], boosted: [] };
    if (this.isFinished) return events;
    const dt = Math.min(0.05, Math.max(0.001, dtIn));
    const h = dt / SUBSTEPS;

    for (let s = 0; s < SUBSTEPS; s++) {
      this.elapsed += h;
      for (const sp of this.spinners) sp.angle += sp.omega * h;
      const active = this.balls.filter((b) => !b.finished);

      for (const b of active) {
        b.vy += GRAVITY * h;
        b.vx *= 1 - 0.15 * h;
        this.applyFields(b, h, events);
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > MAX_SPEED) {
          b.vx *= MAX_SPEED / sp;
          b.vy *= MAX_SPEED / sp;
        }
        b.x += b.vx * h;
        b.y += b.vy * h;

        // side walls
        if (b.x < BALL_R) {
          b.x = BALL_R;
          b.vx = Math.abs(b.vx) * 0.5;
        } else if (b.x > WORLD_W - BALL_R) {
          b.x = WORLD_W - BALL_R;
          b.vx = -Math.abs(b.vx) * 0.5;
        }

        for (const w of this.walls) this.collideSegment(b, w.x1, w.y1, w.x2, w.y2, WALL_THICK / 2, 0, 0, 0);
        if (b.y < b.ghostTo) continue;
        for (const p of this.pegs) {
          if (Math.abs(p.y - b.y) > p.r + BALL_R || Math.abs(p.x - b.x) > p.r + BALL_R) continue;
          if (this.collideCircle(b, p)) {
            if (p.bumper) {
              if (p.glow > 0.15) events.bumperHits++;
              p.glow = 0;
            }
          }
        }
        for (const spn of this.spinners) {
          if (Math.abs(b.y - spn.cy) > spn.len / 2 + BALL_R + BAR_HALF) continue;
          for (let a = 0; a < spn.arms; a++) {
            const ang = spn.angle + (a * Math.PI) / 2;
            const dx = (Math.cos(ang) * spn.len) / 2;
            const dy = (Math.sin(ang) * spn.len) / 2;
            this.collideSegment(
              b,
              spn.cx - dx,
              spn.cy - dy,
              spn.cx + dx,
              spn.cy + dy,
              BAR_HALF,
              spn.omega,
              spn.cx,
              spn.cy,
            );
          }
        }
      }

      // ball vs ball
      for (let i = 0; i < active.length; i++) {
        for (let j = i + 1; j < active.length; j++) this.collideBalls(active[i], active[j]);
      }

      for (const b of active) {
        if (b.y >= this.finishY) {
          b.finished = true;
          b.finishTime = this.elapsed;
          b.vx = 0;
          b.vy = 0;
          events.newlyFinished.push(b);
        }
      }
    }

    // finish order: same-frame finishers by who is further past the line
    events.newlyFinished
      .map((b) => ({ b, tie: this.rng() }))
      .sort((p, q) => p.b.finishTime! - q.b.finishTime! || q.b.y - p.b.y || p.tie - q.tie)
      .map(({ b }) => b)
      .forEach((b) => {
        b.finishOrder = this.nextOrder++;
        b.finishTime = parseFloat(b.finishTime!.toFixed(2));
      });

    for (const p of this.pegs) p.glow += dt;
    for (const p of this.portals) p.glow += dt;
    for (const p of this.pads) p.glow += dt;

    // Stuck detection: nudge anyone who hasn't made progress for a while
    for (const b of this.balls) {
      if (b.finished) continue;
      // progress is a ball's width deeper than its best: bouncing in place (a bar juggling it) is not
      if (b.y > b.bestY + BALL_R * 2) {
        b.bestY = b.y;
        b.stuckFor = 0;
        b.kicks = 0;
      } else {
        b.stuckFor += dt;
        // a straggler late in the round gets less patience, so the last place doesn't drag on
        const late = this.elapsed > LATE;
        if (b.stuckFor > (late ? 1 : 2.2)) {
          b.kicks += late ? 2 : 1;
          // sideways more than up: straight up it lands back where it sat; the second time it slips through, downward
          b.vx = (this.rng() < 0.5 ? -1 : 1) * randRange(170, 280, this.rng);
          b.vy = b.kicks > 1 ? randRange(150, 220, this.rng) : -randRange(60, 140, this.rng);
          if (b.kicks > 1) b.ghostTo = b.y + 90;
          b.stuckFor = 0;
          events.kicked.push(b);
        }
      }
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 7) b.trail.shift();
    }

    // Safety net: never let a round run forever
    if (this.elapsed > MAX_SECONDS) {
      const rest = this.balls.filter((b) => !b.finished).sort((a, b) => b.y - a.y);
      for (const b of rest) {
        b.finished = true;
        b.finishOrder = this.nextOrder++;
        b.finishTime = parseFloat(this.elapsed.toFixed(2));
        events.newlyFinished.push(b);
      }
    }

    this.isFinished = this.balls.every((b) => b.finished);
    return events;
  }

  /** Portals draw a ball in and send it on; pads speed it up or hold it back while it is over them */
  private applyFields(b: Ball, h: number, events: MarbleEvents) {
    for (let i = 0; i < this.portals.length; i++) {
      if (b.portals & (1 << i)) continue;
      const p = this.portals[i];
      const dx = p.from.x - b.x;
      const dy = p.from.y - b.y;
      if (Math.abs(dx) > PORTAL_PULL || Math.abs(dy) > PORTAL_PULL) continue;
      const d = Math.hypot(dx, dy) || 0.0001;
      if (d < PORTAL_R) {
        b.portals |= 1 << i;
        b.x = p.to.x;
        b.y = p.to.y + 4;
        b.vx = randRange(-110, 110, this.rng);
        b.vy = randRange(40, 120, this.rng);
        b.bestY = b.y;
        b.stuckFor = 0;
        b.ghostTo = 0;
        p.glow = 0;
        events.warped.push({ ball: b, portal: i });
        return;
      }
      if (d < PORTAL_PULL) {
        const pull = 1500 * (1 - d / PORTAL_PULL);
        b.vx += (dx / d) * pull * h;
        b.vy += (dy / d) * pull * h;
        // the swirl takes the spin out, so nobody circles it for long
        b.vx *= 1 - 2.5 * h;
        b.vy *= 1 - 2.5 * h;
      }
    }
    for (const p of this.pads) {
      if (Math.abs(b.x - p.x) > p.w / 2 || Math.abs(b.y - p.y) > p.h / 2 + BALL_R * 0.5) continue;
      if (p.boost) {
        if (b.vy < BOOST_SPEED) {
          b.vy = BOOST_SPEED;
          if (p.glow > 0.2) events.boosted.push(b);
        }
      } else {
        const k = 1 - Math.min(1, 9 * h);
        b.vx *= k;
        b.vy *= k;
      }
      p.glow = 0;
    }
  }

  private collideCircle(b: Ball, p: Peg): boolean {
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const min = p.r + BALL_R;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return false;
    const d = Math.sqrt(d2) || 0.0001;
    const nx = dx / d;
    const ny = dy / d;
    b.x = p.x + nx * min;
    b.y = p.y + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      const spring = p.bumper ? Math.max(0.1, 1 - b.bumps * 0.12) : 0;
      const e = p.bumper ? 0.35 + 0.6 * spring : 0.45;
      b.vx -= (1 + e) * vn * nx;
      b.vy -= (1 + e) * vn * ny;
      if (p.bumper) {
        b.bumps++;
        b.vx += nx * 220 * spring;
        b.vy += ny * 220 * spring;
      }
      // a jitter so balls never balance on top of a peg or a spent bumper
      b.vx += randRange(-18, 18, this.rng) * (p.bumper ? 2.5 : 1);
      if (p.bumper) b.vy = Math.max(-THROW_UP, b.vy);
    }
    return true;
  }

  private collideSegment(
    b: Ball,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    half: number,
    omega: number,
    cx: number,
    cy: number,
  ) {
    const ex = x2 - x1;
    const ey = y2 - y1;
    const len2 = ex * ex + ey * ey;
    let t = ((b.x - x1) * ex + (b.y - y1) * ey) / len2;
    t = Math.max(0, Math.min(1, t));
    const qx = x1 + ex * t;
    const qy = y1 + ey * t;
    const dx = b.x - qx;
    const dy = b.y - qy;
    const min = BALL_R + half;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2) || 0.0001;
    const nx = dx / d;
    const ny = dy / d;
    b.x = qx + nx * min;
    b.y = qy + ny * min;
    // surface velocity of a rotating bar at the contact point
    const svx = -omega * (qy - cy);
    const svy = omega * (qx - cx);
    let rvx = b.vx - svx;
    let rvy = b.vy - svy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const e = omega !== 0 ? 0.55 : 0.3;
      rvx -= (1 + e) * vn * nx;
      rvy -= (1 + e) * vn * ny;
      // light friction along the surface
      const tx = -ny;
      const ty = nx;
      const vt = rvx * tx + rvy * ty;
      rvx -= vt * 0.003 * tx;
      rvy -= vt * 0.003 * ty;
      // a turning bar flings what it hits out along itself, so it doesn't juggle a ball in its sweep
      const rx = qx - cx;
      const ry = qy - cy;
      const rl = Math.hypot(rx, ry);
      if (omega !== 0 && rl > 4) {
        rvx += (rx / rl) * 120;
        rvy += (ry / rl) * 120;
      }
    }
    b.vx = rvx + svx;
    b.vy = omega !== 0 ? Math.max(-THROW_UP, rvy + svy) : rvy + svy;
  }

  private collideBalls(a: Ball, b: Ball) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const min = BALL_R * 2;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2) || 0.0001;
    const nx = dx / d;
    const ny = dy / d;
    const push = (min - d) / 2;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
    const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rv < 0) {
      const j = (-(1 + 0.6) * rv) / 2;
      a.vx -= j * nx;
      a.vy -= j * ny;
      b.vx += j * nx;
      b.vy += j * ny;
    }
  }

  // ---------- queries ----------

  /** Live order: finished first by finish order, then the rest by depth */
  public ranking(): Ball[] {
    return [...this.balls].sort((a, b) => {
      if (a.finished && b.finished) return a.finishOrder! - b.finishOrder!;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.y - a.y;
    });
  }

  public results(): GameResult[] {
    return this.ranking().map((b, i) => ({
      rank: b.finishOrder ?? i + 1,
      participant: b.participant,
      // Record column falls back to seconds; "N위 도착" comes from the registry rankSuffix
      finishTime: b.finishTime ?? this.elapsed,
    }));
  }
}
