import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'photo',
  name: '인물 퀴즈',
  emoji: '📸',
  tagline: '모자이크가 걷히기 전에 누군지 맞히기',
  howTo:
    '직접 넣은 사진(팀원 어릴 적 사진 등)이 크게 확대된 모자이크로 떴다가 점점 물러나며 선명해집니다. 누군지 아는 사람이 외치고, 진행자가 맞힌 사람 이름을 누르면 점수가 올라갑니다. 일찍 맞힐수록 점수가 크고, 마지막 문제는 점수가 2배입니다. 당첨 등수가 동점이면 그 사람들끼리 연장 문제로 가립니다. 사진은 이 브라우저에만 저장되고, 「진행자 창」을 노트북 화면에 띄우면 진행자만 정답을 미리 봅니다.',
  startLabel: '퀴즈 시작',
  playAgainLabel: '퀴즈 재경기',
  rankSuffix: '확정',
  kind: 'quiz',
  deviceFiles: true,
});
