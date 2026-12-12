import { describe, expect, it } from 'vitest';
import type { Participant } from '../types';
import { COMPUTER_LOSER_LINES, lastPlace, LOSER_LINES, pickLines } from './BoardResultView';
import { makeTeam } from './teams';
import type { BoardStanding } from './types';

const member = (id: string): Participant => ({ id, name: id, character: 'mandu', color: 'red', selected: true });
const standing = (rank: number, index: number, members = [member(`m${index}`)]): BoardStanding => ({
  rank,
  team: makeTeam(index, members),
  record: '',
});

describe('board result reaction', () => {
  it('finds the last place, shared ties included, and nobody on a full draw', () => {
    expect(lastPlace([standing(1, 0), standing(2, 1)]).map((s) => s.team.index)).toEqual([1]);
    expect(lastPlace([standing(1, 0), standing(2, 1), standing(2, 2)]).map((s) => s.team.index)).toEqual([1, 2]);
    expect(lastPlace([standing(1, 0), standing(1, 1)])).toEqual([]);
  });

  it('gives each losing team its own line, and the computer a computer line', () => {
    const people = [makeTeam(0, [member('a')]), makeTeam(1, [member('b')])];
    const lines = pickLines(people, () => 0);
    expect(lines).toEqual([LOSER_LINES[0], LOSER_LINES[1]]);
    expect(COMPUTER_LOSER_LINES).toContain(pickLines([makeTeam(1, [])], () => 0.99)[0]);
  });
});
