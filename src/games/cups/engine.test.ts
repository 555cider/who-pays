import { describe, expect, it } from 'vitest';
import type { Participant } from '../../types';
import { seeded } from '../../utils/random';
import { CupsEvent, CupsGame } from './engine';

function players(n: number): Participant[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    character: 'mandu',
    color: 'red',
    selected: true,
  }));
}

/** Nobody taps: every turn runs out and the engine picks */
function run(g: CupsGame): CupsEvent[] {
  const events: CupsEvent[] = [];
  for (let i = 0; i < 60 * 600 && !g.isFinished; i++) events.push(...g.update(1 / 60));
  events.push(...g.update(1 / 60));
  return events;
}

/** Events of the final round only */
function finalRound(ev: CupsEvent[]): CupsEvent[] {
  const at = ev.findIndex((e) => e.type === 'round' && e.final);
  return at < 0 ? [] : ev.slice(at);
}

describe('CupsGame with several winners (꼴등 k명)', () => {
  it.each([2, 3])('n=6 k=%i: k+1 players pick k+1 cups, all lifted together, the k who missed pay', (k) => {
    for (let seed = 1; seed <= 20; seed++) {
      const n = 6;
      const g = new CupsGame(players(n), n - k + 1, seeded(seed), k);
      const ev = run(g);
      expect(g.isFinished).toBe(true);
      expect(g.totalRounds).toBe(n - k);

      const rounds = ev.filter((e) => e.type === 'round');
      expect(rounds).toHaveLength(n - k);
      expect(rounds.filter((e) => e.final)).toHaveLength(1);
      expect(rounds.at(-1)).toMatchObject({ final: true, cups: k + 1, kind: 'safe' });

      const fin = finalRound(ev);
      // Everyone picks before anything is lifted; the last one gets the cup left over
      const firstReveal = fin.findIndex((e) => e.type === 'reveal');
      const picks = fin.slice(0, firstReveal).filter((e) => e.type === 'pick');
      expect(picks).toHaveLength(k + 1);
      expect(picks.at(-1)).toMatchObject({ forced: true });
      expect(new Set(picks.map((e) => (e.type === 'pick' ? e.cup : -1))).size).toBe(k + 1);
      expect(fin.filter((e) => e.type === 'reveal')).toHaveLength(k + 1);
      expect(fin.filter((e) => e.type === 'reveal' && e.special)).toHaveLength(1);

      const finish = ev.filter((e) => e.type === 'finish');
      expect(finish).toHaveLength(1);
      const lasts = finish[0].type === 'finish' ? finish[0].lasts : [];
      expect(finish[0]).toMatchObject({ rank: n - k + 1 });
      expect(lasts).toHaveLength(k);
      expect(lasts).toEqual(g.lasts);

      const results = g.results();
      expect(results.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(
        results
          .filter((r) => r.rank > n - k)
          .map((r) => r.participant.id)
          .sort(),
      ).toEqual([...lasts].sort());
    }
  });

  it('a tap per final turn: each finalist chooses, then the cups open together', () => {
    const g = new CupsGame(players(3), 2, seeded(5), 2);
    const ev: CupsEvent[] = [];
    for (let i = 0; i < 60 * 120 && !g.isFinished; i++) {
      if (g.phase === 'turn' && g.closedCups.length > 1) {
        const free = g.closedCups[0].index;
        expect(g.pick(g.currentPlayer, free)).toBe('ok');
        // Nothing is lifted until the last finalist has the cup left over
        expect(g.phase).toBe(g.closedCups.length ? 'turn' : 'lift');
      }
      ev.push(...g.update(1 / 60));
    }
    while (!g.isFinished) ev.push(...g.update(1 / 60));
    ev.push(...g.update(1 / 60));
    expect(ev.filter((e) => e.type === 'pick' && !e.auto)).toHaveLength(2);
    expect(g.lasts).toHaveLength(2);
  });

  it('one winner keeps the two-cup duel', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const g = new CupsGame(players(6), 6, seeded(seed));
      const ev = run(g);
      const rounds = ev.filter((e) => e.type === 'round');
      expect(rounds).toHaveLength(5);
      expect(rounds.at(-1)).toMatchObject({ final: true, cups: 2 });
      const fin = finalRound(ev);
      const firstReveal = fin.findIndex((e) => e.type === 'reveal');
      expect(fin.slice(0, firstReveal).filter((e) => e.type === 'pick')).toHaveLength(2);
      expect(g.lasts).toHaveLength(1);
      expect(g.results().at(-1)?.recordLabel).toBe('끝까지 남음');
    }
  });
});
