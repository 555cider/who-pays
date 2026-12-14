import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'yut',
  name: '윷놀이 레이스',
  emoji: '🎲',
  tagline: '도·개·걸·윷·모, 지름길과 잡기',
  howTo:
    '한 사람이 말 하나로, 섞인 차례대로 윷을 던져 말판을 돕니다. 모·뒷모·방에 멈추면 지름길로 가고, 백도는 한 칸 뒤로 갑니다(첫 칸에서 백도면 참먹이로 가서 다음 던지기에 들어옵니다). 윷·모가 나오거나 남의 말을 잡으면 한 번 더 던지고(둘 다면 두 번), 잡힌 말은 출발점으로 돌아갑니다. 먼저 들어온 순서가 순위이고, 마지막까지 남은 말이 꼴등입니다.',
  startLabel: '윷 던지기',
  playAgainLabel: '윷놀이 재경기',
  rankSuffix: '도착',
  kind: 'luck',
  multiWinners: true,
});
