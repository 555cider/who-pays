/**
 * Every game, in lobby order. Adding a game: write `<id>/meta.ts`, list it here, and map its screen in `index.ts`
 * (the compiler points at every place that still misses the new id).
 */
import { GameMeta } from './meta';
import { isTv } from '../utils/tv';
import { meta as race } from './race/meta';
import { meta as marble } from './marble/meta';
import { meta as bomb } from './bomb/meta';
import { meta as ladder } from './ladder/meta';
import { meta as sumo } from './sumo/meta';
import { meta as wheel } from './wheel/meta';
import { meta as yut } from './yut/meta';
import { meta as rps } from './rps/meta';
import { meta as cups } from './cups/meta';
import { meta as chosung } from './chosung/meta';
import { meta as photo } from './photo/meta';

export { GAME_KIND_LABEL, recordText } from './meta';
export type { GameKind, GameMeta } from './meta';

export const GAMES = [race, marble, bomb, ladder, sumo, wheel, yut, rps, cups, chosung, photo] as const;

export type GameId = (typeof GAMES)[number]['id'];

export const DEFAULT_GAME: GameId = 'race';

/** Games offered on this device: the TV app leaves out games that need files picked on the device */
export const LOBBY_GAMES: readonly GameMeta<GameId>[] = isTv ? GAMES.filter((g) => !g.deviceFiles) : GAMES;

export function getGame(id: GameId): GameMeta<GameId> {
  return GAMES.find((g) => g.id === id) ?? GAMES[0];
}

/** A game offered on this device, so a saved choice of a game the TV leaves out falls back to the default */
export function isGameId(value: unknown): value is GameId {
  return LOBBY_GAMES.some((g) => g.id === value);
}
