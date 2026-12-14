import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addRound,
  clearToday,
  dayOf,
  emptyRecord,
  hasStreak,
  loadToday,
  msToNextDay,
  recordRows,
  roundItem,
  saveRound,
  streakOf,
  type TodayRecord,
  type TodayRound,
} from './todayRecord';

// Local wall-clock time (the record day follows the device's clock)
const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

const round = (memberId: string, time: number, name = memberId): TodayRound => ({
  at: time,
  game: 'race',
  losers: [{ memberId, name }],
  item: { emoji: '☕', name: '커피' },
});

/** One round per argument; 'a+b' is a round that landed on both */
const withRounds = (...ids: string[]): TodayRecord =>
  ids.reduce(
    (rec, id, i) =>
      addRound(rec, {
        ...round(id, at(2026, 12, 13, 20, i)),
        losers: id.split('+').map((m) => ({ memberId: m, name: m })),
      }),
    emptyRecord(at(2026, 12, 13, 20)),
  );

const ids = (rec: TodayRecord) => rec.rounds.map((r) => r.losers.map((l) => l.memberId).join('+'));

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
});

describe('msToNextDay', () => {
  it('counts to the coming 6 a.m., today or tomorrow', () => {
    expect(msToNextDay(at(2026, 12, 14, 5, 30))).toBe(30 * 60_000);
    expect(msToNextDay(at(2026, 12, 13, 22))).toBe(8 * 3_600_000);
    expect(msToNextDay(at(2026, 12, 13, 6))).toBe(24 * 3_600_000);
  });
});

describe('dayOf', () => {
  it('counts the hours before 6 a.m. as the day before', () => {
    expect(dayOf(at(2026, 12, 13, 5, 59))).toBe('2026-12-12');
    expect(dayOf(at(2026, 12, 13, 6, 0))).toBe('2026-12-13');
    expect(dayOf(at(2026, 12, 13, 23, 59))).toBe('2026-12-13');
    expect(dayOf(at(2027, 1, 1, 2))).toBe('2026-12-31');
  });
});

describe('saved record', () => {
  it('keeps a night past midnight as one day', () => {
    saveRound(round('a', at(2026, 12, 13, 23)));
    saveRound(round('b', at(2026, 12, 14, 1)));
    expect(ids(loadToday(at(2026, 12, 14, 5, 59)))).toEqual(['a', 'b']);
  });

  it('reads as empty once the day has turned, and the next round starts over', () => {
    saveRound(round('a', at(2026, 12, 13, 23)));
    expect(loadToday(at(2026, 12, 14, 6)).rounds).toEqual([]);
    const next = saveRound(round('b', at(2026, 12, 14, 7)));
    expect(next.day).toBe('2026-12-14');
    expect(ids(next)).toEqual(['b']);
  });

  it('empties on clear', () => {
    saveRound(round('a', at(2026, 12, 13, 20)));
    clearToday(at(2026, 12, 13, 21));
    expect(loadToday(at(2026, 12, 13, 21)).rounds).toEqual([]);
  });

  it('drops malformed rounds and survives a malformed value', () => {
    localStorage.setItem(
      'who-pays.today',
      JSON.stringify({ day: '2026-12-13', rounds: [round('a', at(2026, 12, 13, 20)), { memberId: 'x' }, null] }),
    );
    expect(ids(loadToday(at(2026, 12, 13, 21)))).toEqual(['a']);
    localStorage.setItem('who-pays.today', '{oops');
    expect(loadToday(at(2026, 12, 13, 21)).rounds).toEqual([]);
  });
});

describe('streaks', () => {
  it('counts the last rounds in a row of the same member', () => {
    expect(hasStreak(emptyRecord(0))).toBe(false);
    expect(streakOf(withRounds('a', 'b', 'b', 'b'), 'b')).toBe(3);
    expect(hasStreak(withRounds('b', 'b', 'a'))).toBe(false);
  });

  it('shows a streak from two rounds in a row, only for the latest losers', () => {
    const rec = withRounds('a', 'a', 'b', 'b');
    expect(streakOf(rec, 'b')).toBe(2);
    expect(streakOf(rec, 'a')).toBe(0);
    expect(streakOf(withRounds('a', 'b'), 'b')).toBe(0);
    expect(hasStreak(rec)).toBe(true);
  });

  it('counts rounds, not people: everyone of a shared round keeps their own run', () => {
    const rec = withRounds('c', 'a+b', 'b+c', 'b');
    expect(streakOf(rec, 'b')).toBe(3);
    expect(streakOf(rec, 'c')).toBe(0);
    expect(streakOf(withRounds('a+b', 'a+b'), 'a')).toBe(2);
  });
});

describe('recordRows', () => {
  const members = [
    { id: 'a', name: '만두' },
    { id: 'b', name: '붕어빵' },
    { id: 'c', name: '라면' },
  ];

  it('lists players and today’s losers in roster order', () => {
    const rec = withRounds('c', 'a');
    const rows = recordRows(rec, members, new Set(['b', 'c']));
    expect(rows.map((r) => [r.memberId, r.rounds.length])).toEqual([
      ['a', 1],
      ['b', 0],
      ['c', 1],
    ]);
  });

  it('keeps a deleted member under the recorded name', () => {
    let rec = emptyRecord(at(2026, 12, 13, 20));
    rec = addRound(rec, round('gone', at(2026, 12, 13, 20), '푸딩'));
    rec = addRound(rec, round('a', at(2026, 12, 13, 21)));
    const rows = recordRows(rec, members, new Set(['a']));
    expect(rows.map((r) => r.name)).toEqual(['만두', '푸딩']);
    expect(rows[1].rounds).toHaveLength(1);
  });
});

describe('several losers in one round', () => {
  it('saves one round with every loser, and counts it once for each', () => {
    const shared: TodayRound = {
      ...round('a', at(2026, 12, 13, 20)),
      losers: [
        { memberId: 'a', name: '만두' },
        { memberId: 'b', name: '붕어빵' },
      ],
    };
    const rec = saveRound(shared);
    expect(rec.rounds).toHaveLength(1);
    expect(loadToday(at(2026, 12, 13, 21)).rounds[0].losers.map((l) => l.memberId)).toEqual(['a', 'b']);
    const rows = recordRows(rec, [{ id: 'a', name: '만두' }], new Set(['a']));
    expect(rows.map((r) => [r.name, r.rounds.length])).toEqual([
      ['만두', 1],
      ['붕어빵', 1],
    ]);
  });

  it('reads a round saved before (one memberId and name) as that one loser', () => {
    localStorage.setItem(
      'who-pays.today',
      JSON.stringify({
        day: '2026-12-13',
        rounds: [
          { at: at(2026, 12, 13, 20), game: 'race', memberId: 'a', name: '만두', item: { emoji: '☕', name: '커피' } },
          { at: at(2026, 12, 13, 20, 5), game: 'race', losers: [], item: { emoji: '☕', name: '커피' } },
          {
            at: at(2026, 12, 13, 20, 9),
            game: 'race',
            losers: [{ memberId: 'b', name: '붕어빵' }, { memberId: 3 }],
            item: { emoji: '☕', name: '커피' },
          },
        ],
      }),
    );
    const rec = loadToday(at(2026, 12, 13, 21));
    expect(rec.rounds.map((r) => r.losers)).toEqual([
      [{ memberId: 'a', name: '만두' }],
      [{ memberId: 'b', name: '붕어빵' }],
    ]);
  });
});

describe('roundItem', () => {
  it('keeps the item kind only when there is one', () => {
    expect(roundItem({ emoji: '☕', name: '커피' })).toEqual({ emoji: '☕', name: '커피' });
    const task = { emoji: '🍽️', name: '설거지', kind: 'task' as const };
    expect(roundItem(task)).toEqual(task);
  });
});
