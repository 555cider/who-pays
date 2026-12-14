import { BetSettings, GameId, GameResult } from '../types';
import { getGame, LOBBY_GAMES } from '../games/registry';
import { resolveTargetRank } from './rank';

/** Most winners one game can draw (당첨 인원) */
export const MAX_WINNERS = 3;

/** The lobby's 당첨 인원 for this many players: at most one fewer than the players (someone gets away), at least 1 */
export function fitWinners(winners: number, playerCount: number): number {
  return Math.max(1, Math.min(Math.round(winners) || 1, playerCount - 1, MAX_WINNERS));
}

/** Who pays, as ranks: `count` players from rank `start` (one player at `start` when count is 1) */
export interface BetGroup {
  start: number;
  count: number;
}

/**
 * The ranks that pay in this game. One winner: the game's fixed loser (always the last) or the lobby's rank. Two or
 * three: the last ones (꼴등 k명) for a fixed-loser game or a 꼴등 bet, else the first ones (1~k등); no group in between.
 * The rank pick itself is left as it is, so going back to one winner brings it back.
 */
export function betGroup(
  gameId: GameId,
  bet: Pick<BetSettings, 'targetRank' | 'winners'>,
  runnerCount: number,
): BetGroup {
  const n = Math.max(1, runnerCount);
  const count = fitWinners(bet.winners, n);
  const fixed = !!getGame(gameId).fixedLoser;
  // One winner: a number past the players is clamped to them (the last)
  if (count === 1) return { start: fixed ? n : resolveTargetRank(bet.targetRank, n), count };
  // Several: only a 꼴등 pick is the last ones; a number is always the first ones, however few play now
  return { start: fixed || bet.targetRank === 'last' ? n - count + 1 : 1, count };
}

/** The group holds this rank */
export const inGroup = (g: BetGroup, rank: number) => rank >= g.start && rank < g.start + g.count;

/** The game can draw the lobby's 당첨 인원 (every game draws one; only some draw two or three) */
export function gameFitsBet(gameId: GameId, winners: number, runnerCount: number): boolean {
  return fitWinners(winners, runnerCount) === 1 || !!getGame(gameId).multiWinners;
}

/**
 * 다른 게임 candidates: luck games (quizzes need an MC) other than the one just played that can draw the bet and
 * whose paying ranks for these players are the same, so switching never changes who pays (a fixed-loser game and a
 * 1등 bet don't mix).
 */
export function otherGameIds(
  playedId: GameId,
  bet: Pick<BetSettings, 'targetRank' | 'winners'>,
  runnerCount: number,
): GameId[] {
  const g = betGroup(playedId, bet, runnerCount);
  return LOBBY_GAMES.filter((m) => {
    if (m.kind !== 'luck' || m.id === playedId || !gameFitsBet(m.id, bet.winners, runnerCount)) return false;
    const o = betGroup(m.id, bet, runnerCount);
    return o.start === g.start && o.count === g.count;
  }).map((m) => m.id);
}

/** Who pays in a finished bet game, best rank first: the runners at the paying ranks, else the last one */
export function betLosers(
  gameId: GameId,
  bet: Pick<BetSettings, 'targetRank' | 'winners'>,
  results: readonly GameResult[],
): GameResult[] {
  const g = betGroup(gameId, bet, results.length);
  const hit = results.filter((r) => inGroup(g, r.rank)).sort((a, b) => a.rank - b.rank);
  if (hit.length) return hit;
  const last = results.at(-1);
  return last ? [last] : [];
}

/** Fewest players a rematch without someone keeps */
const SIT_OUT_MIN = 2;

/**
 * 「<이름> 빼고 재경기」: the roster with those members (every winner of the round) no longer picked, as presses on
 * their lobby tiles would leave it; null when fewer than two players would be left (or one of them is not playing).
 */
export function sitOut<T extends { id: string; selected: boolean }>(
  members: readonly T[],
  ids: string | readonly string[],
): T[] | null {
  const out = new Set(typeof ids === 'string' ? [ids] : ids);
  if (!out.size || [...out].some((id) => !members.some((m) => m.id === id && m.selected))) return null;
  const left = members.filter((m) => m.selected && !out.has(m.id)).length;
  if (left < SIT_OUT_MIN) return null;
  return members.map((m) => (out.has(m.id) ? { ...m, selected: false } : m));
}
