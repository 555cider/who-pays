import type { Participant } from '../types';
import type { MemberColor } from '../data/roster';

/**
 * Board games: turn-based, every piece in view, played on one device passed around the table (no network, no bet).
 * Members play in teams; a team of one is a single player.
 */
export interface Team {
  /** 0-based seat; the first team plays first */
  index: number;
  /** A member color, so pieces reuse the roster palette (`MEMBER_COLORS`) */
  color: MemberColor;
  /** "빨강팀" */
  name: string;
  /** In playing order inside the team. Empty = the computer plays this team (only games with `minPlayers: 1`). */
  members: Participant[];
}

/** One line of the final ranking. Teams that tie share a rank. */
export interface BoardStanding {
  rank: number;
  team: Team;
  /** Per-game record text: "말 4개 모두 도착", "남은 말 2개" */
  record: string;
}

export interface BoardResult {
  standings: BoardStanding[];
  /** Short highlight lines for the result card: "최장 연속 점프 6번 · 민지" */
  highlights?: string[];
}

/** Lobby choice a board game offers (piece count, turn time). Values are numbers; 0 can mean "off". */
export interface BoardOption {
  id: string;
  label: string;
  choices: { value: number; label: string }[];
  default: number;
  /** Shown only when the computer takes a side (one member selected) */
  soloOnly?: boolean;
}

export type BoardOptionValues = Record<string, number>;

/**
 * Props every board game screen receives. App keeps `teams`, `options` and the callbacks referentially stable;
 * a rematch remounts the screen with a new `key`.
 */
export interface BoardViewProps {
  teams: Team[];
  /** Index into `teams` of the team that moves first; the lobby shows it as 「선」, rematches pass the next team */
  first: number;
  options: BoardOptionValues;
  /** A dialog covers the board (leave confirmation, rules): hold the turn clock and the computer until it closes */
  paused: boolean;
  onFinish: (result: BoardResult) => void;
  onCancel: () => void;
}
