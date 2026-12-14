/**
 * Types for 누가 쏠까
 */
import type { AccessoryId, CharacterId, MemberColor } from './data/roster';
import type { GameId } from './games/registry';

export type { GameId };

/** A team member as edited in the lobby; `selected` = playing in the next game. */
export interface Participant {
  id: string;
  name: string;
  character: CharacterId;
  color: MemberColor;
  /** Worn on top of the character; missing = none. */
  accessory?: AccessoryId;
  /** Shown in a speech bubble when this member finishes 1st. */
  catchphrase?: string;
  selected: boolean;
}

/** What the bet loser treats everyone to, or (`kind: 'task'`) a chore or penalty they do. Missing kind = a treat. */
export interface BetItem {
  emoji: string;
  name: string;
  kind?: 'task';
}

/** Item sets in the lobby: food (treats) and home·work·party penalties */
export type BetPackId = 'food' | 'home' | 'work' | 'party';

export interface BetSettings {
  targetRank: number | 'last'; // e.g. 1st, 2nd, 3rd, or 'last' (always the last finisher)
  /** 당첨 인원, 1~3: with 2 or more, `targetRank` 'last' means the last ones (꼴등 k명), a number the first ones (1~k등) */
  winners: number;
  item: BetItem;
  /** The set `item` was picked from */
  pack: BetPackId;
  /** Last item picked in each set, brought back when switching to it */
  picks: Partial<Record<BetPackId, BetItem>>;
}

export interface GameResult {
  rank: number;
  participant: Participant;
  finishTime: number;
  /** Per-game record text shown in the result table (e.g. "3번째 폭발"). Falls back to finishTime seconds. */
  recordLabel?: string;
}

/**
 * Props every game screen receives; it reports a full ranking (1 = best) through onFinish.
 * App keeps participants and onFinish referentially stable, so a screen may start its game in an effect on them;
 * a rematch remounts the screen with a new `key` instead.
 */
export interface GameViewProps {
  participants: Participant[];
  /** First paying rank */
  targetRank: number;
  /** Paying ranks from `targetRank` on (1 unless the game draws several winners, `multiWinners`) */
  targetCount: number;
  onFinish: (results: GameResult[]) => void;
  onCancel: () => void;
}
