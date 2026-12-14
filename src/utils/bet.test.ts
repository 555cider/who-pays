import { describe, expect, it } from 'vitest';
import type { BetSettings, GameResult } from '../types';
import { GAMES } from '../games/registry';
import { betGroup, betLosers, fitWinners, gameFitsBet, otherGameIds, sitOut } from './bet';

const fixed = GAMES.filter((g) => g.kind === 'luck' && g.fixedLoser).map((g) => g.id);
const ranked = GAMES.filter((g) => g.kind === 'luck' && !g.fixedLoser).map((g) => g.id);
const multi = GAMES.filter((g) => g.kind === 'luck' && g.multiWinners).map((g) => g.id);

type Bet = Pick<BetSettings, 'targetRank' | 'winners'>;
const one = (targetRank: Bet['targetRank']): Bet => ({ targetRank, winners: 1 });

const results = (n: number): GameResult[] =>
  Array.from({ length: n }, (_, i) => ({
    rank: i + 1,
    finishTime: i,
    participant: { id: `p${i + 1}`, name: `P${i + 1}`, character: 'mandu', color: 'red', selected: true },
  }));

describe('fitWinners', () => {
  it('keeps at least one player out of the group, at most 3, at least 1', () => {
    expect(fitWinners(3, 6)).toBe(3);
    expect(fitWinners(3, 3)).toBe(2);
    expect(fitWinners(2, 2)).toBe(1);
    expect(fitWinners(2, 0)).toBe(1);
    expect(fitWinners(5, 9)).toBe(3);
  });
});

describe('betGroup', () => {
  it('one winner: the lobby rank, or the last for a fixed-loser game', () => {
    expect(betGroup('race', one(2), 6)).toEqual({ start: 2, count: 1 });
    expect(betGroup('race', one('last'), 6)).toEqual({ start: 6, count: 1 });
    expect(betGroup('race', one(9), 6)).toEqual({ start: 6, count: 1 });
    expect(betGroup('bomb', one(1), 6)).toEqual({ start: 6, count: 1 });
  });

  it('several: the last ones for 꼴등, the first ones for a rank (never a group in between)', () => {
    expect(betGroup('race', { targetRank: 'last', winners: 2 }, 6)).toEqual({ start: 5, count: 2 });
    expect(betGroup('race', { targetRank: 1, winners: 3 }, 6)).toEqual({ start: 1, count: 3 });
    expect(betGroup('race', { targetRank: 4, winners: 2 }, 6)).toEqual({ start: 1, count: 2 });
    expect(betGroup('bomb', { targetRank: 1, winners: 2 }, 6)).toEqual({ start: 5, count: 2 });
  });

  it('reads the same rank pick for any count, so going back to one winner brings it back', () => {
    expect(betGroup('race', { targetRank: 3, winners: 2 }, 6)).toEqual({ start: 1, count: 2 });
    expect(betGroup('race', { targetRank: 3, winners: 1 }, 6)).toEqual({ start: 3, count: 1 });
    // a number stays the first ones even when fewer play than when it was picked (3등 of 5, then 3 play)
    expect(betGroup('race', { targetRank: 3, winners: 2 }, 3)).toEqual({ start: 1, count: 2 });
    expect(betGroup('race', { targetRank: 5, winners: 2 }, 4)).toEqual({ start: 1, count: 2 });
    // one winner: a number past the players is the last
    expect(betGroup('race', { targetRank: 5, winners: 1 }, 4)).toEqual({ start: 4, count: 1 });
  });

  it('shrinks the count to the players on screen only (the saved pick stays)', () => {
    expect(betGroup('race', { targetRank: 'last', winners: 3 }, 3)).toEqual({ start: 2, count: 2 });
    expect(betGroup('race', { targetRank: 'last', winners: 3 }, 2)).toEqual({ start: 2, count: 1 });
  });
});

describe('betLosers', () => {
  it('everyone at the paying ranks, best rank first', () => {
    const r = results(6).reverse();
    expect(betLosers('race', { targetRank: 'last', winners: 2 }, r).map((x) => x.rank)).toEqual([5, 6]);
    expect(betLosers('race', { targetRank: 1, winners: 3 }, r).map((x) => x.rank)).toEqual([1, 2, 3]);
    expect(betLosers('race', one(3), r).map((x) => x.rank)).toEqual([3]);
  });

  it('falls back to the last result, and to nobody without results', () => {
    const r = results(3).map((x) => ({ ...x, rank: x.rank + 10 }));
    expect(betLosers('race', one(1), r).map((x) => x.participant.id)).toEqual(['p3']);
    expect(betLosers('race', one(1), [])).toEqual([]);
  });
});

describe('gameFitsBet', () => {
  it('every game draws one; only multi-winner games draw more; quizzes never', () => {
    for (const g of GAMES) expect(gameFitsBet(g.id, 1, 6)).toBe(true);
    expect(multi).toEqual(['race', 'marble', 'bomb', 'ladder', 'sumo', 'wheel', 'yut', 'rps', 'cups']);
    expect(gameFitsBet('race', 2, 6)).toBe(true);
    expect(gameFitsBet('bomb', 2, 6)).toBe(true);
    expect(gameFitsBet('chosung', 3, 6)).toBe(false);
    // 2 picked but only 2 play: one winner, so any game fits
    expect(gameFitsBet('chosung', 2, 2)).toBe(true);
  });
});

describe('otherGameIds', () => {
  it('keeps the paying rank: a 1등 bet never switches to a fixed-loser game, and back', () => {
    expect(fixed).toEqual(expect.arrayContaining(['bomb', 'cups']));
    expect(otherGameIds('race', one(1), 5)).toEqual(ranked.filter((id) => id !== 'race'));
    expect(otherGameIds('bomb', one(1), 5)).toEqual(fixed.filter((id) => id !== 'bomb'));
  });

  it('mixes fixed-loser and ranked games when the bet is on the last anyway', () => {
    const all = [...GAMES.filter((g) => g.kind === 'luck').map((g) => g.id)];
    expect(otherGameIds('bomb', one('last'), 5)).toEqual(all.filter((id) => id !== 'bomb'));
    // 5등 of five is the last too
    expect(otherGameIds('cups', one(5), 5)).toEqual(all.filter((id) => id !== 'cups'));
  });

  it('every candidate pays the same rank as the game just played, never itself or a quiz', () => {
    for (const played of GAMES.map((g) => g.id)) {
      for (const rank of [1, 2, 'last'] as const) {
        const ids = otherGameIds(played, one(rank), 4);
        expect(ids).not.toContain(played);
        for (const id of ids) {
          expect(GAMES.find((g) => g.id === id)?.kind).toBe('luck');
          expect(betGroup(id, one(rank), 4)).toEqual(betGroup(played, one(rank), 4));
        }
      }
    }
  });

  it('after a fixed-loser game on a 1등 bet only the other fixed-loser game is left', () => {
    expect(otherGameIds('cups', one(1), 3)).toEqual(['bomb']);
    expect(otherGameIds('bomb', one(1), 3)).toEqual(['cups']);
  });

  it('several winners: only the other multi-winner games with the same group', () => {
    expect(otherGameIds('race', { targetRank: 'last', winners: 2 }, 6)).toEqual(multi.filter((id) => id !== 'race'));
    // A fixed-loser game plays for 꼴등 k명, never for 1~k등
    expect(otherGameIds('ladder', { targetRank: 1, winners: 3 }, 6)).toEqual(
      multi.filter((id) => id !== 'ladder' && !fixed.includes(id)),
    );
    expect(betGroup('bomb', { targetRank: 1, winners: 2 }, 6)).toEqual({ start: 5, count: 2 });
  });
});

describe('sitOut', () => {
  const m = (id: string, selected = true) => ({ id, selected });

  it('unpicks only that member and keeps the roster order and the rest of each entry', () => {
    const roster = [m('a'), m('b', false), m('c'), m('d')];
    expect(sitOut(roster, 'c')).toEqual([m('a'), m('b', false), m('c', false), m('d')]);
    // The roster passed in stays as it was
    expect(roster[2].selected).toBe(true);
  });

  it('refuses when fewer than two players would be left, counting picked members only', () => {
    expect(sitOut([m('a'), m('b')], 'a')).toBeNull();
    expect(sitOut([m('a'), m('b'), m('c', false)], 'b')).toBeNull();
    expect(sitOut([m('a'), m('b'), m('c')], 'b')).toEqual([m('a'), m('b', false), m('c')]);
  });

  it('several winners: all of them sit out, only with two or more left', () => {
    expect(sitOut([m('a'), m('b'), m('c'), m('d')], ['b', 'd'])).toEqual([
      m('a'),
      m('b', false),
      m('c'),
      m('d', false),
    ]);
    expect(sitOut([m('a'), m('b'), m('c')], ['a', 'c'])).toBeNull();
    expect(sitOut([m('a'), m('b'), m('c'), m('d')], ['a', 'x'])).toBeNull();
    expect(sitOut([m('a'), m('b')], [])).toBeNull();
  });

  it('refuses a member who is not playing or not on the roster', () => {
    expect(sitOut([m('a'), m('b'), m('c'), m('d', false)], 'd')).toBeNull();
    expect(sitOut([m('a'), m('b'), m('c')], 'x')).toBeNull();
  });
});
