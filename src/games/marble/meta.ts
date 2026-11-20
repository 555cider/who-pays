import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'marble',
  name: '구슬 낙하',
  emoji: '🔮',
  tagline: '핀·범퍼·회전 막대를 뚫고 먼저 떨어지기',
  howTo:
    '구슬이 된 간식들이 매번 새로 짜이는 장애물 코스를 굴러 내려갑니다. 바닥 결승선에 먼저 닿은 순서가 순위입니다.',
  startLabel: '구슬 투하',
  playAgainLabel: '구슬 재경기',
  rankSuffix: '도착',
  kind: 'luck',
});
