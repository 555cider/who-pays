import { describe, expect, it } from 'vitest';
import type { Participant } from '../../types';
import { makeTeam } from '../teams';
import { beginHuddle, canHuddle, endHuddle, HUDDLE_MS, huddleLeft, noHuddle } from './huddle';

const member = (id: string): Participant => ({ id, name: id, character: 'mandu', color: 'red', selected: true });

describe('작전 타임', () => {
  const pair = makeTeam(0, [member('민지'), member('현우')]);
  const other = makeTeam(1, [member('서연'), member('도윤')]);
  const solo = makeTeam(1, [member('하은')]);
  const computer = makeTeam(1, []);

  it('is only for teams of two or more', () => {
    expect(canHuddle(noHuddle, pair)).toBe(true);
    expect(canHuddle(noHuddle, solo)).toBe(false);
    expect(canHuddle(noHuddle, computer)).toBe(false);
    expect(beginHuddle(noHuddle, solo, 0)).toBe(noHuddle);
  });

  it('lasts 30 seconds and counts down', () => {
    const s = beginHuddle(noHuddle, pair, 1000);
    expect(s.active).toEqual({ team: 0, until: 1000 + HUDDLE_MS });
    expect(HUDDLE_MS).toBe(30_000);
    expect(huddleLeft(s, 11_000)).toBe(20_000);
    expect(huddleLeft(s, 99_000)).toBe(0);
  });

  it('is once per team and one at a time', () => {
    let s = beginHuddle(noHuddle, pair, 0);
    expect(canHuddle(s, other)).toBe(false);
    s = endHuddle(s);
    expect(s.active).toBeNull();
    expect(canHuddle(s, pair)).toBe(false);
    expect(beginHuddle(s, pair, 5)).toBe(s);
    expect(canHuddle(s, other)).toBe(true);
    s = endHuddle(beginHuddle(s, other, 10));
    expect(s.used).toEqual([0, 1]);
  });
});
