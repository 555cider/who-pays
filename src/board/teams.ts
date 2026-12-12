import type { Participant } from '../types';
import type { MemberColor } from '../data/roster';
import { MEMBER_COLORS } from '../data/roster';
import { Rng, rand, shuffle } from '../utils/random';
import type { Team } from './types';

/** Team colors in seat order (two teams are red and blue) */
export const TEAM_COLORS: readonly MemberColor[] = ['red', 'blue', 'green', 'amber', 'violet', 'orange'];

export function teamName(color: MemberColor): string {
  return `${MEMBER_COLORS[color].name}팀`;
}

export function makeTeam(index: number, members: Participant[]): Team {
  const color = TEAM_COLORS[index % TEAM_COLORS.length];
  return { index, color, name: teamName(color), members };
}

/** Largest offered team count that still gives every team a member (at least the smallest offered) */
export function fitTeamCount(wanted: number, offered: readonly number[], players: number): number {
  const ok = offered.filter((n) => n <= Math.max(players, 1));
  if (ok.includes(wanted)) return wanted;
  return ok.length ? ok[ok.length - 1] : offered[0];
}

/** Shuffled players dealt round-robin into `count` teams; team sizes differ by at most one */
export function autoAssign(players: readonly Participant[], count: number, rng: Rng = rand): Team[] {
  const buckets: Participant[][] = Array.from({ length: count }, () => []);
  shuffle(players, rng).forEach((p, i) => buckets[i % count].push(p));
  return shuffle(buckets, rng).map((members, i) => makeTeam(i, members));
}

/** True when the teams hold exactly the given players (by id), whatever the order */
export function sameRoster(teams: readonly Team[], players: readonly Participant[]): boolean {
  const seated = teams.flatMap((t) => t.members.map((m) => m.id));
  return seated.length === players.length && players.every((p) => seated.includes(p.id));
}

/**
 * Keeps the current seating when the selection changes: members who sit out leave their team, edited members are
 * refreshed in place, newcomers join the smallest team (the first one on a tie). Returns `teams` itself when nothing
 * changed.
 */
export function syncTeams(teams: readonly Team[], players: readonly Participant[]): Team[] {
  const byId = new Map(players.map((p) => [p.id, p]));
  let changed = false;
  const next = teams.map((t) => {
    const members = t.members.flatMap((m) => {
      const p = byId.get(m.id);
      if (p !== m) changed = true;
      return p ? [p] : [];
    });
    return members.length === t.members.length && members.every((m, i) => m === t.members[i]) ? t : { ...t, members };
  });
  const seated = new Set(teams.flatMap((t) => t.members.map((m) => m.id)));
  for (const p of players) {
    if (seated.has(p.id) || !next.length) continue;
    changed = true;
    let k = 0;
    next.forEach((t, i) => {
      if (t.members.length < next[k].members.length) k = i;
    });
    next[k] = { ...next[k], members: [...next[k].members, p] };
  }
  return changed ? next : (teams as Team[]);
}

/**
 * Moves a member to team `to`, before member `beforeId` (a reorder inside a team when it is the same team), or to
 * the end. Unknown ids leave the teams as they are.
 */
export function moveMember(teams: readonly Team[], memberId: string, to: number, beforeId?: string): Team[] {
  const member = teams.flatMap((t) => t.members).find((m) => m.id === memberId);
  if (!member || !teams[to] || beforeId === memberId) return teams as Team[];
  const next = teams.map((t) => {
    const members = t.members.filter((m) => m.id !== memberId);
    if (t.index !== teams[to].index) return members.length === t.members.length ? t : { ...t, members };
    const at = beforeId ? members.findIndex((m) => m.id === beforeId) : -1;
    members.splice(at < 0 ? members.length : at, 0, member);
    return { ...t, members };
  });
  // Dropped back where it was (end of its own team, or before its next teammate): the same seating
  const same = next.every((t, i) => t.members.every((m, j) => m.id === teams[i].members[j]?.id));
  return same ? (teams as Team[]) : next;
}

/** Seating the lobby keeps: the teams, and whether someone moved members by hand since the last deal */
export interface Seating {
  teams: Team[];
  manual: boolean;
}

/**
 * Seating after the selection or the team count changed. A new team count deals again. Otherwise the seating stays
 * once someone moved members by hand (newcomers join the smallest team); before that, a different set of players is
 * dealt again, and edits to the same players are only refreshed.
 */
export function reseat(prev: Seating, players: readonly Participant[], count: number, rng: Rng = rand): Seating {
  if (prev.teams.length === count && (prev.manual || sameRoster(prev.teams, players))) {
    const teams = syncTeams(prev.teams, players);
    return teams === prev.teams ? prev : { ...prev, teams };
  }
  return { teams: autoAssign(players, count, rng), manual: false };
}
