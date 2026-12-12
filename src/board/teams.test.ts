import { describe, expect, it } from 'vitest';
import type { Participant } from '../types';
import { seeded } from '../utils/random';
import { autoAssign, fitTeamCount, makeTeam, moveMember, reseat, sameRoster, syncTeams } from './teams';
import type { Team } from './types';

const p = (id: string): Participant => ({ id, name: id, character: 'mandu', color: 'red', selected: true });
const ids = (teams: Team[]) => teams.map((t) => t.members.map((m) => m.id));
const [a, b, c, d, e, f] = ['a', 'b', 'c', 'd', 'e', 'f'].map(p);

describe('fitTeamCount', () => {
  it('keeps the wanted count when every team gets a member, else the largest that does', () => {
    expect(fitTeamCount(4, [2, 3, 4], 12)).toBe(4);
    expect(fitTeamCount(4, [2, 3, 4], 3)).toBe(3);
    expect(fitTeamCount(6, [2, 3, 4, 6], 5)).toBe(4);
    // 4목 only offers 2: one player still gets two teams (the computer takes the other)
    expect(fitTeamCount(4, [2], 1)).toBe(2);
  });
});

describe('autoAssign', () => {
  it('deals everyone, team sizes differ by at most one, colors follow the seat', () => {
    const teams = autoAssign([a, b, c, d, e], 2, seeded(1));
    expect(teams.flatMap((t) => t.members).length).toBe(5);
    expect(teams.map((t) => t.members.length).sort()).toEqual([2, 3]);
    expect(teams.map((t) => t.color)).toEqual(['red', 'blue']);
  });
});

describe('syncTeams', () => {
  const teams = [makeTeam(0, [a, b]), makeTeam(1, [c])];

  it('returns the same teams when nothing changed', () => {
    expect(syncTeams(teams, [a, b, c])).toBe(teams);
  });

  it('puts a newcomer in the smallest team and keeps everyone else where they are', () => {
    expect(ids(syncTeams(teams, [a, b, c, d]))).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    // A tie goes to the first team
    expect(ids(syncTeams(teams, [a, b, c, d, e]))).toEqual([
      ['a', 'b', 'e'],
      ['c', 'd'],
    ]);
  });

  it('drops members who sit out, even if it empties a team', () => {
    expect(ids(syncTeams(teams, [a, b]))).toEqual([['a', 'b'], []]);
  });

  it('refreshes an edited member in place', () => {
    const renamed = { ...b, name: '비' };
    const next = syncTeams(teams, [a, renamed, c]);
    expect(next[0].members[1]).toBe(renamed);
    expect(next[1]).toBe(teams[1]);
  });
});

describe('moveMember', () => {
  const teams = [makeTeam(0, [a, b, c]), makeTeam(1, [d, e])];

  it('returns the same teams when a name is dropped back where it was', () => {
    expect(moveMember(teams, 'c', 0)).toBe(teams);
    expect(moveMember(teams, 'a', 0, 'b')).toBe(teams);
  });

  it('moves to the end of another team', () => {
    expect(ids(moveMember(teams, 'b', 1))).toEqual([
      ['a', 'c'],
      ['d', 'e', 'b'],
    ]);
  });

  it('moves before a member of another team, or reorders inside a team', () => {
    expect(ids(moveMember(teams, 'a', 1, 'e'))).toEqual([
      ['b', 'c'],
      ['d', 'a', 'e'],
    ]);
    expect(ids(moveMember(teams, 'c', 0, 'a'))).toEqual([
      ['c', 'a', 'b'],
      ['d', 'e'],
    ]);
  });

  it('leaves the teams alone for an unknown member or team', () => {
    expect(moveMember(teams, 'x', 1)).toBe(teams);
    expect(moveMember(teams, 'a', 5)).toBe(teams);
  });

  it('keeps seat, color and name of every team', () => {
    expect(moveMember(teams, 'a', 1).map((t) => [t.index, t.color, t.name])).toEqual([
      [0, 'red', '빨강팀'],
      [1, 'blue', '파랑팀'],
    ]);
  });
});

describe('reseat', () => {
  it('deals again when the selection changes before any move by hand', () => {
    const prev = { teams: [makeTeam(0, [a]), makeTeam(1, [b])], manual: false };
    const next = reseat(prev, [a, b, c, d], 2, seeded(3));
    expect(next.manual).toBe(false);
    expect(sameRoster(next.teams, [a, b, c, d])).toBe(true);
  });

  it('keeps a seating moved by hand and adds newcomers to the smallest team', () => {
    const prev = { teams: [makeTeam(0, [a, b, c]), makeTeam(1, [d])], manual: true };
    const next = reseat(prev, [a, b, c, d, e, f], 2);
    expect(ids(next.teams)).toEqual([
      ['a', 'b', 'c'],
      ['d', 'e', 'f'],
    ]);
    expect(next.manual).toBe(true);
  });

  it('keeps the seating when only a member was edited', () => {
    const prev = { teams: [makeTeam(0, [a, c]), makeTeam(1, [b])], manual: false };
    expect(reseat(prev, [a, b, c], 2)).toBe(prev);
    expect(ids(reseat(prev, [a, { ...b, name: '비' }, c], 2).teams)).toEqual([['a', 'c'], ['b']]);
  });

  it('deals again for a new team count, moved by hand or not', () => {
    const prev = { teams: [makeTeam(0, [a, b, c]), makeTeam(1, [d])], manual: true };
    const next = reseat(prev, [a, b, c, d], 4, seeded(2));
    expect(next.teams.length).toBe(4);
    expect(next.teams.every((t) => t.members.length === 1)).toBe(true);
    expect(next.manual).toBe(false);
  });
});
