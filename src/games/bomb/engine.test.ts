import { describe, expect, it } from 'vitest';
import type { Participant } from '../../types';
import { seeded } from '../../utils/random';
import { BombEvent, BombGame } from './engine';

function players(n: number): Participant[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    character: 'mandu',
    color: 'red',
    selected: true,
  }));
}

function run(g: BombGame): BombEvent[] {
  const events: BombEvent[] = [];
  for (let i = 0; i < 60 * 600 && !g.isFinished; i++) events.push(...g.update(1 / 60));
  events.push(...g.update(1 / 60));
  return events;
}

describe('BombGame', () => {
  it('one player: over at once, and that player pays', () => {
    const g = new BombGame(players(1), 1, seeded(1));
    const ev = run(g);
    expect(ev).toEqual([{ type: 'finish', targets: ['p0'], rank: 1 }]);
    expect(g.results().map((r) => r.rank)).toEqual([1]);
  });

  it.each([
    [2, 1],
    [6, 1],
    [6, 2],
    [6, 3],
    [12, 1],
    [12, 3],
  ])('n=%i k=%i: k rounds, each a bomb going off on the holder, who pays from 꼴등 up', (n, k) => {
    for (let seed = 1; seed <= 15; seed++) {
      const g = new BombGame(players(n), 1, seeded(seed), k);
      const ev = run(g);
      expect(g.isFinished).toBe(true);

      const rounds = ev.filter((e) => e.type === 'round');
      expect(rounds.map((e) => e.alive)).toEqual(Array.from({ length: k }, (_, i) => n - i));
      expect(rounds.map((e) => e.final)).toEqual(Array.from({ length: k }, (_, i) => i === k - 1));

      // the bomb only goes to someone else still in, and goes off in the hands of the last one it went to
      const out = new Set<string>();
      let holder = '';
      for (const e of ev) {
        if (e.type === 'round') holder = e.holder;
        if (e.type === 'hop') {
          expect(e.from).toBe(holder);
          expect(e.to).not.toBe(e.from);
          expect(out.has(e.to)).toBe(false);
          holder = e.to;
        }
        if (e.type === 'brink') expect(e.holder).toBe(holder);
        if (e.type === 'blast') {
          expect(e.id).toBe(holder);
          out.add(e.id);
        }
      }
      const blasts = ev.filter((e) => e.type === 'blast');
      expect(blasts.map((e) => e.rank)).toEqual(Array.from({ length: k }, (_, i) => n - i));

      const finish = ev.filter((e) => e.type === 'finish');
      expect(finish).toEqual([{ type: 'finish', targets: [...blasts].reverse().map((e) => e.id), rank: n - k + 1 }]);

      const results = g.results();
      expect(results.map((r) => r.rank)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      const paying = results.filter((r) => r.rank > n - k);
      expect(paying.map((r) => r.participant.id)).toEqual(g.targetIds);
      expect(paying.every((r) => r.recordLabel === (k > 1 ? `${n - r.rank + 1}번째 폭발` : '폭발'))).toBe(true);
      // survivors: shortest total hold first
      const held = results.filter((r) => r.rank <= n - k).map((r) => r.finishTime);
      expect(held).toEqual([...held].sort((a, b) => a - b));
      expect(results[0].recordLabel).toMatch(/^폭탄 \d+\.\d초$/);
    }
  });

  it('asks for at most one fewer winner than the players, whatever the lobby rank', () => {
    expect(new BombGame(players(2), 1, seeded(1), 3).targetCount).toBe(1);
    expect(new BombGame(players(4), 2, seeded(1), 3).targetCount).toBe(3);
  });

  it('6 players, 1 winner: the bomb goes off 7~13 s in, after hops that speed up', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const g = new BombGame(players(6), 6, seeded(seed));
      const ev = run(g);
      expect(g.elapsed).toBeGreaterThan(7);
      expect(g.elapsed).toBeLessThan(13.5);
      const hops = ev.filter((e) => e.type === 'hop');
      expect(hops.length).toBeGreaterThan(8);
      expect(hops.at(-1)!.type === 'hop' && hops.at(-1)!.heat).toBeGreaterThan(0.9);
    }
  });

  it('the first holder pays no more often than anyone else (1/n)', () => {
    const games = 3000;
    let firstPays = 0;
    for (let s = 0; s < games; s++) {
      const g = new BombGame(players(6), 6, seeded(50_000 + s));
      const ev = run(g);
      const first = ev.find((e) => e.type === 'round');
      if (first?.type === 'round' && g.targetIds[0] === first.holder) firstPays++;
    }
    // 1/6 ≈ 0.167; ±0.03 is about 4 standard deviations at 3000 games
    expect(firstPays / games).toBeGreaterThan(0.137);
    expect(firstPays / games).toBeLessThan(0.197);
  });
});
