import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'marble',
  name: '구슬 낙하',
  emoji: '🔮',
  tagline: '회전 막대·소용돌이·가속 발판을 지나 먼저 떨어지기',
  howTo:
    '구슬이 된 간식들이 매번 새로 짜이는 코스를 굴러 내려갑니다. 노란 회전 막대는 구슬을 쳐 내고, 소용돌이에 빨려 들어간 구슬은 같은 색 소용돌이에서 나옵니다. 초록 발판은 구슬을 빠르게, 주황 발판은 느리게 합니다. 바닥 결승선에 먼저 닿은 순서가 순위입니다.',
  startLabel: '구슬 투하',
  playAgainLabel: '구슬 재경기',
  rankSuffix: '도착',
  kind: 'luck',
  multiWinners: true,
});
