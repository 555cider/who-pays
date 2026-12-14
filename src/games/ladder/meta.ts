import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'ladder',
  name: '사다리 타기',
  emoji: '🪜',
  tagline: '다 함께 출발, 가로줄마다 뒤바뀌는 당첨 칸 주인',
  howTo:
    '모두 한 사다리를 동시에 내려갑니다. 바닥의 등수 카드는 처음부터 보이고, 그중 당첨 카드가 표시돼 있습니다. 가로줄은 가려져 있다가 누군가 지나갈 때 드러나서 미리 따라가 볼 수 없고, 가로줄을 지날 때마다 당첨 칸 쪽으로 가는 사람이 바뀝니다. 마지막 구간은 느리게 내려가고, 모두 동시에 도착하는 순간 당첨 카드 위의 사람이 당첨자입니다.',
  startLabel: '사다리 출발',
  playAgainLabel: '사다리 재경기',
  rankSuffix: '배정',
  kind: 'luck',
  multiWinners: true,
});
