import React from 'react';
import { Dices, HandCoins } from 'lucide-react';
import type { LobbyMode } from '../../board/useBoardSetup';
import { type Segment, SegmentSwitch } from './SegmentSwitch';

const MODES: Segment<LobbyMode>[] = [
  { id: 'bet', label: '내기 게임', title: '미니 게임 한 판으로 당첨자 결정', Icon: HandCoins },
  { id: 'board', label: '보드게임', title: '기기 한 대를 돌려 가며 하는 보드게임', Icon: Dices },
];

/** Top of the lobby: bet mini games or board games. The rest of the lobby follows the choice. */
export const ModeSwitch: React.FC<{ value: LobbyMode; onChange: (mode: LobbyMode) => void }> = ({
  value,
  onChange,
}) => <SegmentSwitch segments={MODES} value={value} onChange={onChange} label="놀이 종류" />;
