import { Participant, GameResult } from '../../types';
import { Rng, rand } from '../../utils/random';
import { exitKind, rankedResults, suspenseRankOrder } from '../shared/suspense';

/**
 * Sumo ring knockout: characters sit on a round ring, dash into each other and bounce off.
 * The ring shrinks over time; a body whose centre leaves the ring is out of the ring.
 *
 * Ranks follow the shared suspense rule (shared/suspense.ts): each ring-out takes the next rank of
 * suspenseRankOrder(n, targetRank) — worse than the bet rank = 'out' (탈락), better = 'safe' (탈출) —
 * and the last body left in the ring takes the bet rank. With a 꼴등 bet everyone pushed out is safe
 * and the last one standing pays; with a 1등 bet it is the classic knockout.
 *
 * Several winners (`count`, the bet ranks targetRank … targetRank+count-1): the game ends once `count` bodies are
 * left in the ring, and those take the bet ranks together (nearer the centre first; nobody ranked them otherwise).
 *
 * When count+1 bodies are left the game enters the final: they glide to their marks (the shikiri lines for two)
 * for a short standoff, then fight on a ring that shrinks faster. Pure TS with fixed physics substeps
 * (update(dt) → events), deterministic for a given random source, so it runs headless.
 *
 * World units: the ring starts with radius 1 around (0, 0).
 */

/** Physics substep (seconds) */
export const STEP = 1 / 120;
/** Ring stays full size this long after the start */
export const SHRINK_DELAY = 0.6;
/** Simulation hard cap: bodies still in the ring are ranked by distance from the centre */
export const HARD_CAP = 60;
/** Final standoff (count+1 left): the finalists glide to their marks and wait this long */
export const STANDOFF = 1.6;
/** Standoff spots as a share of the ring radius (matches the shikiri lines drawn by the view) */
const STANDOFF_X = 0.3;
/** Start positions as a share of the ring radius */
const START_R = 0.8;
/** Velocity damping per second (exp) */
const DAMP = 1.6;
/** Damping for bodies flying off the ring */
const OUT_DAMP = 0.6;
/** Base dash speed (world units / s) */
const DASH_SPEED = 0.95;
/** Mild pull toward the centre (world units / s²) at the ring edge */
const PULL = 2.4;
const RESTITUTION = 0.9;
/** Extra impulse on top of the elastic bounce so hits feel punchy */
const KNOCK_BONUS = 0.25;
/** Final (count+1 left): softer bounce and slower dashes, so it is a shoving match that lasts */
const FINAL_BOUNCE = 0.35;
const FINAL_DASH = 0.75;
/** Ring shrinks this much faster in the final */
const FINAL_SHRINK = 1.8;
/** In the final the ring reaches its minimum in about this many seconds */
const FINAL_SECONDS = 5.5;
/** Final fight this long → sudden death: ring shrinks faster still and AI gets aggressive */
const DUEL_GRACE = 5;
/**
 * Lull before the final: `from` seconds after the last ring-out (or the start) the pressure starts to build, and
 * reaches its full strength `ramp` seconds later; at full pressure the AI dashes `aggr` harder. Three bodies are big
 * and meet seldom (their only lull is before the first ring-out), so their pressure comes sooner and harder.
 */
function lullTiming(n: number): { from: number; ramp: number; aggr: number } {
  return n <= 3 ? { from: 0.7, ramp: 2, aggr: 1.1 } : { from: 1, ramp: 3, aggr: 0.6 };
}
/** At full pressure the ring shrinks this much faster */
const LULL_SHRINK = 1.5;
/** Minimum closing speed that reports a hit event */
const HIT_MIN = 0.45;
/** Out bodies keep flying (visual) this long */
const FLY_TIME = 1.6;

export type ExitKind = 'out' | 'safe';

export interface SumoBody {
  participant: Participant;
  seat: number;
  mass: number;
  /** Body radius (world units) */
  r: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  alive: boolean;
  /** 1 = first to leave the ring */
  outNo?: number;
  rank?: number;
  /** 탈락 (worse than the bet ranks) or 탈출 (better) — unset for the ones left in the ring */
  kind?: ExitKind;
  outAt?: number;
  /** Ranked by distance at the hard cap */
  judged?: boolean;
  /** Seconds until the next dash */
  cooldown: number;
  /** >0 while dashing (visual lean) */
  dash: number;
  /** Direction of the current/last dash */
  dashAngle: number;
}

export type SumoEvent =
  | { type: 'hit'; a: string; b: string; x: number; y: number; strength: number }
  /** decisive: this ring-out leaves `count` bodies in the ring, so it also decides the bet ranks */
  | { type: 'out'; id: string; rank: number; outNo: number; kind: ExitKind; decisive: boolean; x: number; y: number }
  | { type: 'shrink' }
  /** count+1 bodies left: standoff starts */
  | { type: 'final'; ids: string[] }
  /** Standoff over: the final fight starts */
  | { type: 'fight' }
  | { type: 'suddenDeath' }
  /** survivors = the bodies left in the ring, they take the bet ranks from `rank` on (best first) */
  | { type: 'finish'; survivors: string[]; rank: number; timeout: boolean };

export function bodyRadius(n: number): number {
  if (n <= 3) return 0.17;
  if (n <= 5) return 0.15;
  if (n <= 8) return 0.13;
  return 0.115;
}

/** Ring shrinks from 1 to the minimum over this many seconds (normal pace) */
export function shrinkDuration(n: number): number {
  return 8 + 1.4 * n;
}

export class SumoGame {
  public readonly bodies: SumoBody[];
  public readonly baseR: number;
  public readonly minRing: number;
  /** Ring stops shrinking here until the final, so it has room to fight */
  public readonly finalRing: number;
  /** First bet rank, taken by the bodies left in the ring */
  public readonly targetRank: number;
  /** Bet ranks from targetRank on: bodies left when the game ends */
  public readonly count: number;
  /** Ranks handed to the 1st, 2nd … ring-out */
  public readonly order: number[];
  public ring = 1;
  public elapsed = 0;
  /** Bodies left in the ring at the end, best rank first */
  public survivors: string[] = [];
  public timedOut = false;
  public done = false;
  /** Seconds of standoff left (>0 while the finalists glide to their marks) */
  public standoff = 0;
  /** count+1 bodies left */
  public final = false;

  private acc = 0;
  private outs = 0;
  private duelTime = 0;
  /** Seconds since the last ring-out (or the start) */
  private sinceOut = 0;
  private finishSent = false;
  private shrinkSent = false;
  private suddenSent = false;
  private finalSent = false;
  private standoffFrom: { x: number; y: number }[] = [];
  private standoffTo: { x: number; y: number }[] = [];
  private readonly rng: Rng;
  private readonly shrinkRate: number;
  private readonly lull: ReturnType<typeof lullTiming>;

  constructor(participants: Participant[], targetRank = participants.length, rng: Rng = rand, targetCount = 1) {
    this.rng = rng;
    const n = participants.length;
    this.targetRank = Math.min(Math.max(1, Math.round(targetRank)), Math.max(1, n));
    // someone has to get away: at most n-1 winners, and none past the last rank
    this.count = Math.max(1, Math.min(Math.round(targetCount) || 1, n - this.targetRank + 1, n - 1));
    this.order = suspenseRankOrder(n, this.targetRank, this.count);
    this.baseR = bodyRadius(n);
    this.minRing = this.baseR * 2.3;
    this.finalRing = Math.max(0.5, this.minRing * 1.6);
    this.shrinkRate = (1 - this.minRing) / shrinkDuration(n);
    this.lull = lullTiming(n);
    const rot = this.rng() * Math.PI * 2;
    this.bodies = participants.map((p, seat) => {
      const a = rot + (seat / Math.max(1, n)) * Math.PI * 2;
      const mass = 0.85 + this.rng() * 0.3;
      return {
        participant: p,
        seat,
        mass,
        r: this.baseR * (1 + (mass - 1) * 0.6),
        x: Math.cos(a) * START_R,
        y: Math.sin(a) * START_R,
        vx: 0,
        vy: 0,
        alive: true,
        // first dashes are staggered so the opening is not one big pile-up
        cooldown: 0.15 + this.rng() * 0.5,
        dash: 0,
        dashAngle: a + Math.PI,
      };
    });
    if (n >= 2 && n === this.count + 1) this.final = true;
    if (n <= 1) {
      this.done = true;
      const only = this.bodies[0];
      if (only) {
        only.rank = 1;
        only.outAt = 0;
        only.x = 0;
        only.y = 0;
        this.survivors = [only.participant.id];
      }
    }
  }

  get alive(): SumoBody[] {
    return this.bodies.filter((b) => b.alive);
  }

  get isFinished(): boolean {
    return this.done;
  }

  /** Ring-outs so far */
  get outCount(): number {
    return this.outs;
  }

  /** Kind of the next ring-out ('out' 탈락 / 'safe' 탈출), undefined when none is left */
  get nextKind(): ExitKind | undefined {
    const r = this.order[this.outs];
    return r === undefined ? undefined : exitKind(r, this.targetRank, this.count);
  }

  /** Rank the next ring-out takes */
  get nextRank(): number | undefined {
    return this.order[this.outs];
  }

  /** Ring is currently shrinking */
  get shrinking(): boolean {
    return (
      !this.done &&
      this.standoff <= 0 &&
      this.elapsed >= SHRINK_DELAY &&
      this.ring > (this.final ? this.minRing : this.finalRing) + 1e-6
    );
  }

  /** Final has run long: ring shrinks faster and AI gets aggressive */
  get suddenDeath(): boolean {
    return this.duelTime > DUEL_GRACE;
  }

  update(dt: number): SumoEvent[] {
    const ev: SumoEvent[] = [];
    if (this.done) {
      if (!this.finishSent) {
        this.finishSent = true;
        ev.push({ type: 'finish', survivors: this.survivors, rank: this.targetRank, timeout: this.timedOut });
      }
      // let knocked-out bodies finish their flight
      this.acc += dt;
      while (this.acc >= STEP) {
        this.acc -= STEP;
        this.flyOut(STEP);
      }
      return ev;
    }
    if (this.final && !this.finalSent) {
      // count+1 players from the start: announce the final right away (no standoff, they already face off)
      this.finalSent = true;
      ev.push({ type: 'final', ids: this.alive.map((b) => b.participant.id) });
    }
    this.acc += dt;
    while (this.acc >= STEP && !this.done) {
      this.acc -= STEP;
      this.step(STEP, ev);
    }
    return ev;
  }

  private step(h: number, ev: SumoEvent[]) {
    this.elapsed += h;
    const alive = this.alive;

    if (this.standoff > 0) {
      this.flyOut(h);
      this.standoff = Math.max(0, this.standoff - h);
      // ease the finalists onto their marks
      const t = 1 - this.standoff / STANDOFF;
      const e = t >= 0.7 ? 1 : 1 - Math.pow(1 - t / 0.7, 3);
      alive.forEach((b, i) => {
        const from = this.standoffFrom[i];
        const to = this.standoffTo[i];
        b.x = from.x + (to.x - from.x) * e;
        b.y = from.y + (to.y - from.y) * e;
        b.vx = 0;
        b.vy = 0;
        b.dash = 0;
        b.dashAngle = Math.atan2(-to.y, -to.x);
      });
      if (this.standoff <= 0) {
        // all charge at the same moment
        for (const b of alive) b.cooldown = 0.05 + this.rng() * 0.15;
        ev.push({ type: 'fight' });
      }
      return;
    }

    if (this.final) this.duelTime += h;
    const sudden = this.duelTime > DUEL_GRACE;
    if (sudden && !this.suddenSent) {
      this.suddenSent = true;
      ev.push({ type: 'suddenDeath' });
    }

    // a lull before the final builds pressure: the ring closes in faster and the AI pushes harder
    this.sinceOut += h;
    const lull = this.final ? 0 : Math.min(1, Math.max(0, (this.sinceOut - this.lull.from) / this.lull.ramp));

    // ring
    if (this.elapsed >= SHRINK_DELAY) {
      if (!this.shrinkSent) {
        this.shrinkSent = true;
        ev.push({ type: 'shrink' });
      }
      const finalRate = Math.max(this.shrinkRate * FINAL_SHRINK, (this.finalRing - this.minRing) / FINAL_SECONDS);
      const rate = (this.final ? finalRate : this.shrinkRate * (1 + LULL_SHRINK * lull)) * (sudden ? 2 : 1);
      this.ring = Math.max(this.final ? this.minRing : this.finalRing, this.ring - rate * h);
    }

    // aggression grows as the game goes on and in the final
    const aggr =
      1 +
      Math.min(0.5, this.elapsed / 40) +
      (this.final ? 0.15 : 0) +
      this.lull.aggr * lull +
      (sudden ? 0.25 + Math.min(0.5, (this.duelTime - DUEL_GRACE) / 6) : 0);

    for (const b of alive) {
      b.dash = Math.max(0, b.dash - h);
      b.cooldown -= h;
      if (b.cooldown <= 0) this.dashAt(b, alive, aggr);

      // centre pull, stronger near the edge
      const d = Math.hypot(b.x, b.y);
      if (d > 1e-6) {
        const edge = d / this.ring;
        const a = PULL * edge * edge * (b.dash > 0 ? 0.3 : 1);
        b.vx -= (b.x / d) * a * h;
        b.vy -= (b.y / d) * a * h;
      }
      const k = Math.exp(-DAMP * h);
      b.vx *= k;
      b.vy *= k;
      b.x += b.vx * h;
      b.y += b.vy * h;
    }

    // collisions
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) this.collide(alive[i], alive[j], ev);
    }

    this.flyOut(h);

    // ring-outs
    const outs = alive.filter((b) => Math.hypot(b.x, b.y) > this.ring);
    if (outs.length) {
      // farther out leaves first; never drop the last `count` bodies standing
      outs.sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y));
      outs.splice(Math.max(0, alive.length - this.count));
      // the final (count+1 left) always gets played: from more in the ring, don't let one frame skip it
      const finalists = this.count + 1;
      const keep = alive.length > finalists ? Math.max(0, finalists - (alive.length - outs.length)) : 0;
      for (const b of outs.splice(outs.length - keep, keep)) {
        const d = Math.hypot(b.x, b.y) || 1;
        const ux = b.x / d;
        const uy = b.y / d;
        b.x = ux * this.ring * 0.97;
        b.y = uy * this.ring * 0.97;
        const vout = b.vx * ux + b.vy * uy;
        if (vout > 0) {
          b.vx -= ux * vout * 1.5;
          b.vy -= uy * vout * 1.5;
        }
      }
      if (outs.length) this.sinceOut = 0;
      for (const b of outs) {
        const rank = this.order[this.outs];
        this.outs++;
        b.alive = false;
        b.outNo = this.outs;
        b.rank = rank;
        b.kind = exitKind(rank, this.targetRank, this.count);
        b.outAt = this.elapsed;
        // fling outward so the fall reads clearly
        const d = Math.hypot(b.x, b.y) || 1;
        const ux = b.x / d;
        const uy = b.y / d;
        const vout = b.vx * ux + b.vy * uy;
        const boost = Math.max(0, 1.1 - vout);
        b.vx += ux * boost;
        b.vy += uy * boost;
        ev.push({
          type: 'out',
          id: b.participant.id,
          rank,
          outNo: b.outNo,
          kind: b.kind,
          decisive: this.outs === this.bodies.length - this.count,
          x: b.x,
          y: b.y,
        });
      }
      const left = this.alive;
      if (left.length <= this.count) this.finish(left, ev, false);
      else if (left.length === this.count + 1 && !this.final) this.startFinal(left, ev);
    }

    if (!this.done && this.elapsed >= HARD_CAP) this.timeout(ev);
  }

  private startFinal(left: SumoBody[], ev: SumoEvent[]) {
    this.final = true;
    this.finalSent = true;
    this.standoff = STANDOFF;
    this.standoffFrom = left.map((o) => ({ x: o.x, y: o.y }));
    if (left.length === 2) {
      // face off across the shikiri lines (left/right); whoever is more to the left takes the left line
      const [a, b] = left;
      const off = Math.max(STANDOFF_X * this.ring, (a.r + b.r) / 2 + 0.06);
      const side = a.x <= b.x ? -1 : 1;
      this.standoffTo = [
        { x: side * off, y: 0 },
        { x: -side * off, y: 0 },
      ];
      const [l, r] = side < 0 ? [a, b] : [b, a];
      ev.push({ type: 'final', ids: [l.participant.id, r.participant.id] });
      return;
    }
    // three or more: evenly round the centre, each keeping its side (angle order) so nobody crosses
    const m = left.length;
    const rMax = Math.max(...left.map((o) => o.r));
    const off = Math.max(STANDOFF_X * this.ring, (rMax + 0.03) / Math.sin(Math.PI / m));
    const ang = (o: SumoBody) => Math.atan2(o.y, o.x);
    const byAngle = [...left].sort((a, b) => ang(a) - ang(b));
    const base = ang(byAngle[0]);
    this.standoffTo = left.map((o) => {
      const a = base + (byAngle.indexOf(o) / m) * Math.PI * 2;
      return { x: Math.cos(a) * off, y: Math.sin(a) * off };
    });
    ev.push({ type: 'final', ids: byAngle.map((o) => o.participant.id) });
  }

  private dashAt(b: SumoBody, alive: SumoBody[], aggr: number) {
    const others = alive.filter((o) => o !== b);
    if (!others.length) return;
    let target: SumoBody;
    if (this.rng() < 0.6) {
      target = others.reduce((best, o) =>
        Math.hypot(o.x - b.x, o.y - b.y) < Math.hypot(best.x - b.x, best.y - b.y) ? o : best,
      );
    } else {
      target = others[Math.min(others.length - 1, Math.floor(this.rng() * others.length))];
    }
    const tx = target.x + target.vx * 0.15;
    const ty = target.y + target.vy * 0.15;
    let ang = Math.atan2(ty - b.y, tx - b.x) + (this.rng() - 0.5) * 0.6;
    // near the edge, don't charge outward: bend the dash toward the centre
    const d = Math.hypot(b.x, b.y);
    if (d / this.ring > 0.7) {
      const out = Math.atan2(b.y, b.x);
      const diff = Math.atan2(Math.sin(ang - out), Math.cos(ang - out));
      if (Math.abs(diff) < Math.PI / 2) ang = out + Math.sign(diff || 1) * (Math.PI / 2 + 0.3);
    }
    const speed = DASH_SPEED * aggr * (this.final && !this.suddenDeath ? FINAL_DASH : 1) * (0.85 + this.rng() * 0.3);
    b.vx = b.vx * 0.35 + Math.cos(ang) * speed;
    b.vy = b.vy * 0.35 + Math.sin(ang) * speed;
    b.dash = 0.3;
    b.dashAngle = ang;
    b.cooldown = (0.75 + this.rng() * 0.9) / aggr;
  }

  private collide(a: SumoBody, b: SumoBody, ev: SumoEvent[]) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const minD = a.r + b.r;
    if (dist >= minD) return;
    const nx = dist > 1e-9 ? dx / dist : 1;
    const ny = dist > 1e-9 ? dy / dist : 0;
    const ia = 1 / a.mass;
    const ib = 1 / b.mass;
    // separate
    const overlap = minD - dist;
    a.x -= nx * overlap * (ia / (ia + ib));
    a.y -= ny * overlap * (ia / (ia + ib));
    b.x += nx * overlap * (ib / (ia + ib));
    b.y += ny * overlap * (ib / (ia + ib));
    // closing speed along the normal
    const vrel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (vrel <= 0) return;
    // the final is a pushing match (soft bounce) until sudden death brings the punch back
    const bounce = this.final && !this.suddenDeath ? FINAL_BOUNCE : RESTITUTION + KNOCK_BONUS;
    const j = ((1 + bounce) * vrel) / (ia + ib);
    a.vx -= nx * j * ia;
    a.vy -= ny * j * ia;
    b.vx += nx * j * ib;
    b.vy += ny * j * ib;
    if (vrel >= HIT_MIN) {
      ev.push({
        type: 'hit',
        a: a.participant.id,
        b: b.participant.id,
        x: a.x + nx * a.r,
        y: a.y + ny * a.r,
        strength: vrel,
      });
    }
  }

  private flyOut(h: number) {
    const k = Math.exp(-OUT_DAMP * h);
    for (const b of this.bodies) {
      if (b.alive || b.outAt === undefined || b.judged) continue;
      if (this.elapsed - b.outAt > FLY_TIME && !this.done) continue;
      b.vx *= k;
      b.vy *= k;
      b.x += b.vx * h;
      b.y += b.vy * h;
    }
  }

  /** The bodies left take the bet ranks, nearer the centre first */
  private finish(left: SumoBody[], ev: SumoEvent[], timeout: boolean) {
    const stay = [...left].sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
    stay.forEach((b, i) => {
      b.rank = this.targetRank + i;
      b.outAt = this.elapsed;
    });
    this.survivors = stay.map((b) => b.participant.id);
    this.timedOut = timeout;
    this.done = true;
    this.finishSent = true;
    ev.push({ type: 'finish', survivors: this.survivors, rank: this.targetRank, timeout });
  }

  /** Hard cap: farther from the centre counts as leaving the ring first; the closest `count` stay */
  private timeout(ev: SumoEvent[]) {
    const left = this.alive.sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y));
    const stay = left.splice(Math.max(0, left.length - this.count));
    for (const b of left) {
      const rank = this.order[this.outs++];
      b.alive = false;
      b.judged = true;
      b.rank = rank;
      b.kind = exitKind(rank, this.targetRank, this.count);
      b.outAt = this.elapsed;
      b.vx = b.vy = 0;
    }
    this.finish(stay, ev, true);
  }

  results(): GameResult[] {
    return rankedResults(
      this.bodies,
      (b) => b.outAt ?? this.elapsed,
      (b) =>
        b.judged
          ? '시간 종료 판정'
          : b.outNo
            ? `${b.outNo}번째 ${b.kind === 'safe' ? '탈출' : '탈락'}`
            : this.timedOut
              ? '판정 잔류'
              : this.bodies.length <= 1
                ? '단독 출전'
                : this.count > 1
                  ? '끝까지 남음'
                  : '최후의 1인',
    );
  }
}
