import { Participant, GameResult } from '../../types';
import { rand, randRange, Rng, shuffle } from '../../utils/random';

/**
 * Marble drop simulation: every participant is a ball rolling down a randomly assembled
 * obstacle course (pegs, bumpers, spinning bars, funnels, shelves). Order of reaching the
 * finish line is the ranking. Pure TS, no DOM — rendered by MarbleView on a canvas.
 */

export const WORLD_W = 420;
export const BALL_R = 12;
const GRAVITY = 900;
const MAX_SPEED = 820;
const SUBSTEPS = 4;
const WALL_THICK = 6;
const MAX_SECONDS = 40;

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
  trail: { x: number; y: number }[];
}

export interface Section {
  kind: 'pegs' | 'bumpers' | 'spinners' | 'funnel' | 'shelves';
  y0: number;
  y1: number;
}

export interface MarbleEvents {
  bumperHits: number;
  newlyFinished: Ball[];
  kicked: Ball[];
}

export class MarbleSimulation {
  public balls: Ball[];
  public pegs: Peg[] = [];
  public walls: Wall[] = [];
  public spinners: Spinner[] = [];
  public sections: Section[] = [];
  public finishY = 0;
  public elapsed = 0;
  public isFinished = false;
  private nextOrder = 1;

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
        trail: [],
      };
    });
  }

  // ---------- course generation ----------

  private buildCourse() {
    let y = 110;
    const kinds: Section['kind'][] = ['pegs', 'bumpers', 'spinners', 'funnel', 'shelves'];
    const plan: Section['kind'][] = ['pegs'];
    while (plan.length < 5) {
      const pick = kinds[Math.floor(this.rng() * kinds.length)];
      if (pick !== plan[plan.length - 1]) plan.push(pick);
    }
    for (const kind of plan) {
      const h = kind === 'funnel' ? 230 : kind === 'shelves' ? 420 : 360;
      this.sections.push({ kind, y0: y, y1: y + h });
      this.addSection(kind, y, h);
      y += h;
    }
    // Final pegs + funnel toward the finish line
    this.sections.push({ kind: 'pegs', y0: y, y1: y + 220 });
    this.addPegs(y, 220);
    y += 220;
    this.sections.push({ kind: 'funnel', y0: y, y1: y + 200 });
    this.addFunnel(y, 200, WORLD_W / 2, 92);
    y += 260;
    this.finishY = y;
  }

  private addSection(kind: Section['kind'], y: number, h: number) {
    if (kind === 'pegs') this.addPegs(y, h);
    else if (kind === 'bumpers') this.addBumpers(y, h);
    else if (kind === 'spinners') this.addSpinners(y, h);
    else if (kind === 'funnel')
      this.addFunnel(y, h, randRange(130, WORLD_W - 130, this.rng), randRange(64, 80, this.rng));
    else this.addShelves(y, h);
  }

  private addPegs(y0: number, h: number) {
    const rowGap = 52;
    const colGap = 50;
    const rows = Math.floor(h / rowGap);
    const offset = randRange(0, colGap, this.rng);
    for (let r = 0; r < rows; r++) {
      const shift = (r % 2) * (colGap / 2) + offset;
      for (let x = shift; x < WORLD_W; x += colGap) {
        if (x < 22 || x > WORLD_W - 22) continue;
        this.pegs.push({ x, y: y0 + 22 + r * rowGap, r: 5, bumper: false, glow: 9 });
      }
    }
  }

  private addBumpers(y0: number, h: number) {
    const count = 4 + Math.floor(this.rng() * 3);
    const placed: Peg[] = [];
    for (let tries = 0; placed.length < count && tries < 200; tries++) {
      const r = randRange(18, 26, this.rng);
      const x = randRange(40 + r, WORLD_W - 40 - r, this.rng);
      const y = randRange(y0 + 40, y0 + h - 40, this.rng);
      // keep gaps wide enough for a ball so bumpers can't trap anyone
      const ok = placed.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + r + BALL_R * 2 + 24);
      if (ok) placed.push({ x, y, r, bumper: true, glow: 9 });
    }
    this.pegs.push(...placed);
  }

  private addSpinners(y0: number, h: number) {
    const count = 2 + Math.floor(this.rng() * 2);
    const band = h / count;
    for (let i = 0; i < count; i++) {
      const len = randRange(100, 150, this.rng);
      const cx = randRange(len / 2 + 30, WORLD_W - len / 2 - 30, this.rng);
      this.spinners.push({
        cx,
        cy: y0 + band * (i + 0.5),
        len,
        angle: this.rng() * Math.PI,
        omega: (this.rng() < 0.5 ? -1 : 1) * randRange(1.8, 3.4, this.rng),
      });
    }
  }

  private addFunnel(y0: number, h: number, gx: number, gap: number) {
    this.walls.push({ x1: 0, y1: y0, x2: gx - gap / 2, y2: y0 + h });
    this.walls.push({ x1: WORLD_W, y1: y0, x2: gx + gap / 2, y2: y0 + h });
  }

  private addShelves(y0: number, h: number) {
    const count = 3;
    const step = h / count;
    const startLeft = this.rng() < 0.5;
    for (let i = 0; i < count; i++) {
      const fromLeft = (i % 2 === 0) === startLeft;
      const len = WORLD_W * randRange(0.55, 0.62, this.rng);
      const y = y0 + step * i + 30;
      const drop = randRange(95, 120, this.rng);
      if (fromLeft) this.walls.push({ x1: 0, y1: y, x2: len, y2: y + drop });
      else this.walls.push({ x1: WORLD_W, y1: y, x2: WORLD_W - len, y2: y + drop });
    }
  }

  // ---------- physics ----------

  public update(dtIn: number): MarbleEvents {
    const events: MarbleEvents = { bumperHits: 0, newlyFinished: [], kicked: [] };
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

        for (const p of this.pegs) {
          if (Math.abs(p.y - b.y) > p.r + BALL_R || Math.abs(p.x - b.x) > p.r + BALL_R) continue;
          if (this.collideCircle(b, p)) {
            if (p.bumper) {
              if (p.glow > 0.15) events.bumperHits++;
              p.glow = 0;
            }
          }
        }
        for (const w of this.walls) this.collideSegment(b, w.x1, w.y1, w.x2, w.y2, 0, 0, 0);
        for (const spn of this.spinners) {
          const dx = (Math.cos(spn.angle) * spn.len) / 2;
          const dy = (Math.sin(spn.angle) * spn.len) / 2;
          this.collideSegment(b, spn.cx - dx, spn.cy - dy, spn.cx + dx, spn.cy + dy, spn.omega, spn.cx, spn.cy);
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

    // Stuck detection: nudge anyone who hasn't made progress for a while
    for (const b of this.balls) {
      if (b.finished) continue;
      if (b.y > b.bestY + 6) {
        b.bestY = b.y;
        b.stuckFor = 0;
      } else {
        b.stuckFor += dt;
        if (b.stuckFor > 2.0) {
          b.vx = randRange(-260, 260, this.rng);
          b.vy = -randRange(120, 220, this.rng);
          b.stuckFor = 0;
          b.bestY = b.y;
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
      const e = p.bumper ? 0.95 : 0.45;
      b.vx -= (1 + e) * vn * nx;
      b.vy -= (1 + e) * vn * ny;
      if (p.bumper) {
        b.vx += nx * 220;
        b.vy += ny * 220;
      } else {
        // tiny jitter so balls never balance on top of a peg
        b.vx += randRange(-18, 18, this.rng);
      }
    }
    return true;
  }

  private collideSegment(
    b: Ball,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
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
    const min = BALL_R + WALL_THICK / 2;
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
      const e = omega !== 0 ? 0.7 : 0.3;
      rvx -= (1 + e) * vn * nx;
      rvy -= (1 + e) * vn * ny;
      // light friction along the surface
      const tx = -ny;
      const ty = nx;
      const vt = rvx * tx + rvy * ty;
      rvx -= vt * 0.003 * tx;
      rvy -= vt * 0.003 * ty;
    }
    b.vx = rvx + svx;
    b.vy = rvy + svy;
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
