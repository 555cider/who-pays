import { describe, expect, it } from 'vitest';
import { STARTER_COUNTS, starterMembers } from './roster';

describe('starterMembers', () => {
  it('fills every offered head count with distinct, selected, named members', () => {
    for (const n of STARTER_COUNTS) {
      const ms = starterMembers(n);
      expect(ms).toHaveLength(n);
      for (const key of ['id', 'name', 'character', 'color'] as const) {
        expect(new Set(ms.map((m) => m[key])).size).toBe(n);
      }
      expect(ms.every((m) => m.selected && m.name.length > 0)).toBe(true);
    }
  });

  it('names members after their characters', () => {
    expect(starterMembers(3).map((m) => m.name)).toEqual(['만두', '붕어빵', '컵라면']);
  });
});
