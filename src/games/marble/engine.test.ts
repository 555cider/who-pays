import { describe, expect, it } from 'vitest';
import type { Participant } from '../../types';
import { seeded } from '../../utils/random';
import { BALL_R, BAR_HALF, MarbleSimulation, SECTION_KINDS, WORLD_W } from './engine';

const players = (n: number): Participant[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    character: 'mandu',
    color: 'red',
    selected: true,
  }));

const courses = Array.from({ length: 300 }, (_, s) => new MarbleSimulation(players(6), seeded(s)));

/** Course height the TV camera shows at its closest outside the finish (1280×720, zoomed in on a lone ball) */
const VIEW = 300;

describe('marble course', () => {
  it('has every kind of section', () => {
    for (const sim of courses) expect(new Set(sim.sections.map((s) => s.kind))).toEqual(new Set(SECTION_KINDS));
  });

  it('shows something moving wherever the camera stops', () => {
    for (const sim of courses) {
      const movers = [
        ...sim.spinners.map((s) => [s.cy - s.len / 2, s.cy + s.len / 2]),
        ...sim.portals.flatMap((p) => [p.from.y, p.to.y].map((y) => [y - 20, y + 20])),
      ];
      for (let top = 0; top + VIEW < sim.finishY - 120; top += 10)
        expect(
          movers.some(([a, b]) => b > top && a < top + VIEW),
          `window at ${top}`,
        ).toBe(true);
    }
  });

  it('keeps a ball’s width around every spinner’s sweep', () => {
    for (const sim of courses)
      sim.spinners.forEach((s, i) => {
        const reach = s.len / 2 + BAR_HALF;
        expect(s.cx - reach).toBeGreaterThan(BALL_R * 2);
        expect(WORLD_W - s.cx - reach).toBeGreaterThan(BALL_R * 2);
        for (const o of sim.spinners.slice(0, i))
          expect(Math.hypot(o.cx - s.cx, o.cy - s.cy)).toBeGreaterThan(reach + o.len / 2 + BAR_HALF + BALL_R * 2);
        for (const p of sim.pegs) expect(Math.hypot(p.x - s.cx, p.y - s.cy)).toBeGreaterThan(reach + p.r + BALL_R * 2);
      });
  });

  it('ends a round within 24 seconds', () => {
    for (let s = 0; s < 12; s++) {
      const sim = new MarbleSimulation(players(6), seeded(s));
      while (!sim.isFinished && sim.elapsed < 60) sim.update(1 / 60);
      expect(sim.elapsed).toBeLessThan(24);
    }
  });
});
