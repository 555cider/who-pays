import { getGame, type GameId } from '../games/registry';

/** Ways out of a running game: the back button, 홈 or the logo in the header, the game's own 경기 중단 */
export type LeaveWay = 'back' | 'home' | 'cancel';

/**
 * Whether a press on the way out of a running game asks first (경기를 그만둘까요?). 경기 중단 says what it does, so it
 * asks only in a quiz, which takes minutes; a luck game is over within a minute, and a board game's own button takes
 * two presses.
 */
export function asksBeforeLeaving(way: LeaveWay, game: { kind: 'board' } | { kind: 'bet'; id: GameId }): boolean {
  return way !== 'cancel' || (game.kind === 'bet' && getGame(game.id).kind === 'quiz');
}
