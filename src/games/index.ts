import React from 'react';
import { GameId, GameViewProps } from '../types';
import { RaceView } from './race/RaceView';
import { MarbleView } from './marble/MarbleView';
import { BombView } from './bomb/BombView';
import { LadderView } from './ladder/LadderView';
import { SumoView } from './sumo/SumoView';
import { WheelView } from './wheel/WheelView';
import { YutView } from './yut/YutView';
import { RpsView } from './rps/RpsView';
import { CupsView } from './cups/CupsView';
import { ChosungView } from './chosung/ChosungView';
import { PhotoView } from './photo/PhotoView';

/** Play screen for each game. Add a new game here after its registry entry. */
export const GAME_VIEWS: Record<GameId, React.FC<GameViewProps>> = {
  race: RaceView,
  marble: MarbleView,
  bomb: BombView,
  ladder: LadderView,
  sumo: SumoView,
  wheel: WheelView,
  yut: YutView,
  rps: RpsView,
  cups: CupsView,
  chosung: ChosungView,
  photo: PhotoView,
};
