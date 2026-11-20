import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'bomb',
  name: '폭탄 돌리기',
  emoji: '💣',
  tagline: '탈출권 잡으면 탈출, 마지막에 폭탄 터진 사람이 당첨',
  howTo:
    '판마다 탈출권이 돌다 멈추면 그때 쥔 사람이 탈출하고, 먼저 탈출할수록 높은 등수입니다. 마지막 두 명이 남으면 폭탄이 둘 사이를 오가다 터지고, 폭탄이 터진 사람이 쏩니다. 이 게임은 로비에서 고른 등수와 상관없이 폭탄 터진 사람이 쏩니다.',
  fixedLoser: '폭탄 터진 사람',
  startLabel: '폭탄 점화',
  playAgainLabel: '폭탄 재경기',
  rankSuffix: '확정',
  kind: 'luck',
});
