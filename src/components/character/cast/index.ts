import type { CharacterId } from '../../../data/roster';
import type { Snack } from '../kit';
import { mandu } from './mandu';
import { bungeo } from './bungeo';
import { ramen } from './ramen';
import { onigiri } from './onigiri';
import { egg } from './egg';
import { pudding } from './pudding';
import { milk } from './milk';
import { goguma } from './goguma';
import { tangerine } from './tangerine';
import { toast } from './toast';
import { strawberry } from './strawberry';
import { corn } from './corn';
import { broccoli } from './broccoli';
import { mushroom } from './mushroom';
import { potato } from './potato';
import { avocado } from './avocado';

/** Every pickable snack, keyed by character id. */
export const CAST: Record<CharacterId, Snack> = {
  mandu,
  bungeo,
  ramen,
  onigiri,
  egg,
  pudding,
  milk,
  goguma,
  tangerine,
  toast,
  strawberry,
  corn,
  broccoli,
  mushroom,
  potato,
  avocado,
};
