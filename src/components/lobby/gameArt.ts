import type { GameId } from '../../types';
import race from './art/race.webp';
import marble from './art/marble.webp';
import bomb from './art/bomb.webp';
import ladder from './art/ladder.webp';
import sumo from './art/sumo.webp';
import wheel from './art/wheel.webp';
import yut from './art/yut.webp';
import rps from './art/rps.webp';
import cups from './art/cups.webp';
import chosung from './art/chosung.webp';
import photo from './art/photo.webp';

/** A moment of each bet game for its lobby card, cropped from the game's own screen (400×250) */
export const GAME_ART: Record<GameId, string> = {
  race,
  marble,
  bomb,
  ladder,
  sumo,
  wheel,
  yut,
  rps,
  cups,
  chosung,
  photo,
};
