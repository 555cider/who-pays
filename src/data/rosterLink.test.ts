import { describe, expect, it } from 'vitest';
import { Participant } from '../types';
import { mergeMembers } from './rosterLink';

const member = (id: string, name: string, selected: boolean): Participant => ({
  id,
  name,
  character: 'mandu',
  color: 'red',
  selected,
});

describe('mergeMembers', () => {
  const current = [member('a', 'A', true), member('b', 'B', false), member('c', 'C', true)];
  const incoming = [member('x', 'B', false), member('y', 'D', false)];

  it('keeps who is picked for a shared member list', () => {
    const out = mergeMembers(current, incoming);
    expect(out.map((m) => [m.id, m.name, m.selected])).toEqual([
      ['a', 'A', true],
      ['b', 'B', false],
      ['c', 'C', true],
      ['y', 'D', false],
    ]);
  });

  it('picks exactly the incoming members with pick', () => {
    const out = mergeMembers(current, incoming, true);
    expect(out.map((m) => [m.id, m.name, m.selected])).toEqual([
      ['a', 'A', false],
      ['b', 'B', true],
      ['c', 'C', false],
      ['y', 'D', true],
    ]);
  });
});
