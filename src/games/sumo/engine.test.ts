import { describe, expect, it } from 'vitest';
import type { Participant } from '../../types';
import { seeded } from '../../utils/random';
import { SumoGame } from './engine';

const players = (n: number): Participant[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    character: 'mandu',
    color: 'red',
    selected: true,
  }));

describe('sumo pacing', () => {
  it('someone leaves the ring early and the ring-outs keep coming until the final', () => {
    const firsts: number[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const g = new SumoGame(players(6), 6, seeded(seed));
      let last = 0;
      let longest = 0;
      while (!g.isFinished) {
        const before = g.final;
        for (const e of g.update(1 / 60)) {
          if (e.type === 'out' && !before) {
            if (!firsts[seed - 1]) firsts[seed - 1] = g.elapsed;
            longest = Math.max(longest, g.elapsed - last);
            last = g.elapsed;
          }
        }
      }
      expect(longest, `seed=${seed}`).toBeLessThan(8);
    }
    firsts.sort((a, b) => a - b);
    expect(firsts[firsts.length >> 1]).toBeLessThanOrEqual(4);
  });

  it('three big bodies still get a first ring-out early', () => {
    const firsts: number[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const g = new SumoGame(players(3), 3, seeded(seed));
      while (!g.isFinished && !g.outCount) g.update(1 / 60);
      firsts.push(g.elapsed);
    }
    firsts.sort((a, b) => a - b);
    expect(firsts[firsts.length >> 1]).toBeLessThanOrEqual(4);
    expect(firsts[firsts.length - 1]).toBeLessThan(5.5);
  });
});
