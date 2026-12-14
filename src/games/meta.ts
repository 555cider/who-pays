import type { GameResult } from '../types';

export type GameKind = 'luck' | 'quiz';

/** What the lobby, rules modal and result screen show for a game. Each game folder keeps its own in `meta.ts`. */
export interface GameMeta<Id extends string = string> {
  id: Id;
  name: string;
  emoji: string;
  /** One-line hook shown on the picker card */
  tagline: string;
  /** How ranks are decided, shown in the rules modal */
  howTo: string;
  startLabel: string;
  playAgainLabel: string;
  /** Verb for a rank in the result table: "3위 완주", "3위 도착" */
  rankSuffix: string;
  /** 'quiz' games need an MC tapping who answered; the lobby lists them in their own group */
  kind: GameKind;
  /**
   * Who pays in a game whose theme already names the loser (the bomb goes off on them), shown in place of the
   * lobby's rank pick. Such a game always plays for 꼴등: a 1등 bet would make the bomb a good thing to get.
   */
  fixedLoser?: string;
  /** Draws 2~3 winners at once (the lobby's 당첨 인원); other games play for one only */
  multiWinners?: true;
  /** Plays with files picked on the device (photos): left out of the TV app, where there is no file picker */
  deviceFiles?: true;
}

/** Keeps the literal id, so the registry can derive `GameId` from the list of games. */
export function defineGame<const Id extends string>(meta: GameMeta<Id>): GameMeta<Id> {
  return meta;
}

export const GAME_KIND_LABEL: Record<GameKind, string> = {
  luck: '운에 맡기는 게임',
  quiz: '퀴즈 · 진행자가 정답 처리',
};

/** Record column of the result table: the game's own text, else the finish time */
export function recordText(r: GameResult): string {
  return r.recordLabel ?? `${r.finishTime.toFixed(2)}초`;
}
