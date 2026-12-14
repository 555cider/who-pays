import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'race',
  name: '간식 달리기',
  emoji: '🏃',
  tagline: '8초 스피드 레이스, 엎치락뒤치락 역전',
  howTo: '3-2-1 카운트다운 후 간식들이 8초 안팎으로 질주합니다. 결승선을 먼저 통과한 순서가 순위입니다.',
  startLabel: '레이스 출발',
  playAgainLabel: '레이스 재경기',
  rankSuffix: '완주',
  kind: 'luck',
  multiWinners: true,
});
