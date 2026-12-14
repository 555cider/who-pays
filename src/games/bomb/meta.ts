import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'bomb',
  name: '폭탄 돌리기',
  emoji: '💣',
  tagline: '불붙은 폭탄을 돌리다 터질 때 쥔 사람이 당첨',
  howTo:
    '불붙은 폭탄이 남은 사람들 사이를 점점 빠르게 오가다, 숨겨진 도화선이 다 타면 그때 쥔 사람의 손에서 터지고 그 사람이 당첨입니다. 언제 터질지는 아무도 모르고, 누구나 터질 확률이 같습니다. 당첨 인원이 2명 이상이면 그만큼 폭탄을 돌립니다. 살아남은 사람은 폭탄을 쥔 시간이 짧을수록 높은 등수입니다. 이 게임은 로비에서 고른 등수와 상관없이 폭탄 터진 사람이 당첨입니다.',
  fixedLoser: '폭탄 터진 사람',
  startLabel: '폭탄 점화',
  playAgainLabel: '폭탄 재경기',
  rankSuffix: '확정',
  kind: 'luck',
  multiWinners: true,
});
