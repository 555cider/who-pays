import { describe, expect, it } from 'vitest';
import { exitKind, suspenseRankOrder } from './suspense';

describe('suspenseRankOrder', () => {
  it('hands out every rank but the target, worse ones first', () => {
    expect(suspenseRankOrder(5, 5)).toEqual([1, 2, 3, 4]);
    expect(suspenseRankOrder(5, 1)).toEqual([5, 4, 3, 2]);
    expect(suspenseRankOrder(5, 3)).toEqual([5, 4, 1, 2]);
  });

  it('leaves the paying band to the last players with several winners', () => {
    expect(suspenseRankOrder(6, 5, 2)).toEqual([1, 2, 3, 4]);
    expect(suspenseRankOrder(6, 1, 2)).toEqual([6, 5, 4, 3]);
    expect(suspenseRankOrder(6, 4, 3)).toEqual([1, 2, 3]);
  });

  it('keeps the band inside the field', () => {
    expect(suspenseRankOrder(4, 4, 2)).toEqual([1, 2]);
    expect(suspenseRankOrder(2, 1, 2)).toEqual([]);
  });
});

describe('exitKind', () => {
  it('is out below the band and safe above it', () => {
    expect(exitKind(6, 4, 2)).toBe('out');
    expect(exitKind(3, 4, 2)).toBe('safe');
    expect(exitKind(5, 4)).toBe('out');
  });
});
