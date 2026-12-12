import React from 'react';
import type { BoardGameId } from './registry';
import type { BoardViewProps } from './types';
import { YutnoriView } from './yutnori/YutnoriView';
import { DiamondView } from './diamond/DiamondView';
import { FourView } from './four/FourView';
import { OmokView } from './omok/OmokView';

/** Play screen for each board game. Add a new game here after its registry entry. */
export const BOARD_VIEWS: Record<BoardGameId, React.FC<BoardViewProps>> = {
  yutnori: YutnoriView,
  diamond: DiamondView,
  four: FourView,
  omok: OmokView,
};
