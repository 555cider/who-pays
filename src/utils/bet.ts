import { BetSettings, GameId } from '../types';
import { getGame } from '../games/registry';
import { resolveTargetRank } from './rank';

/** The rank that pays in this game: its fixed loser (always the last) when it has one, else the lobby's pick. */
export function gameTargetRank(gameId: GameId, targetRank: BetSettings['targetRank'], runnerCount: number): number {
  return getGame(gameId).fixedLoser ? Math.max(1, runnerCount) : resolveTargetRank(targetRank, runnerCount);
}
