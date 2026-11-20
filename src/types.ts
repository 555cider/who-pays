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

/** What the bet winner treats everyone to. */
export interface BetItem {
  emoji: string;
  name: string;
}

export interface BetSettings {
  targetRank: number | 'last'; // e.g. 1st, 2nd, 3rd, or 'last' (always the last finisher)
  item: BetItem;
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
  targetRank: number;
  onFinish: (results: GameResult[]) => void;
  onCancel: () => void;
}
