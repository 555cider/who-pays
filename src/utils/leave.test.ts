import { describe, expect, it } from 'vitest';
import { GAMES } from '../games/registry';
import { asksBeforeLeaving } from './leave';

describe('asksBeforeLeaving', () => {
  it('back and 홈 ask in every game', () => {
    for (const way of ['back', 'home'] as const) {
      for (const { id } of GAMES) expect(asksBeforeLeaving(way, { kind: 'bet', id })).toBe(true);
      expect(asksBeforeLeaving(way, { kind: 'board' })).toBe(true);
    }
  });

  it('경기 중단 asks in the two quizzes only', () => {
    const asking = GAMES.filter(({ id }) => asksBeforeLeaving('cancel', { kind: 'bet', id })).map((g) => g.id);
    expect(asking).toEqual(['chosung', 'photo']);
    expect(asksBeforeLeaving('cancel', { kind: 'board' })).toBe(false);
  });
});
