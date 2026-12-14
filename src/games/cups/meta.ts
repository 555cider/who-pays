import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'cups',
  name: '복불복 컵',
  emoji: '🥤',
  tagline: '내 손으로 고르는 컵, 마지막 두 잔에서 판가름',
  howTo:
    '판마다 컵(최대 6개) 중 하나가 통과 컵이고, 차례가 된 사람이 직접 컵을 고릅니다(시간이 지나면 자동 선택). 통과 컵을 찾은 사람이 그 판에 빠져나가고, 먼저 빠져나갈수록 높은 등수입니다. 마지막 판은 두 사람이 컵 두 개를 동시에 열고, 끝까지 통과하지 못한 사람이 당첨입니다. 당첨 인원이 2명 이상이면 마지막 판은 당첨 인원보다 한 명 많은 사람이 컵을 하나씩 골라 동시에 열고, 통과 컵을 못 찾은 사람이 모두 당첨입니다. 이 게임은 로비에서 고른 등수와 상관없이 통과 못 한 사람이 당첨입니다.',
  fixedLoser: '통과 못 한 사람',
  startLabel: '컵 놓기',
  playAgainLabel: '복불복 재경기',
  rankSuffix: '확정',
  kind: 'luck',
  multiWinners: true,
});
