import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'chosung',
  name: '초성 퀴즈',
  emoji: '🔤',
  tagline: 'ㅊㅅ ㅋㅈ, 먼저 외치는 사람이 임자',
  howTo:
    '화면에 정답의 초성과 분야가 뜹니다. 아는 사람이 소리 내어 외치고, 진행자가 맞힌 사람 이름을 누르면 점수가 올라갑니다. 시간이 지나면 글자가 하나씩 드러나고, 일찍 맞힐수록 점수가 크고, 마지막 문제는 점수가 2배입니다. 당첨 등수가 동점이면 그 사람들끼리 연장 문제로 가립니다. 진행자는 「진행자 창」을 노트북 화면에 띄우면 정답을 미리 보며 진행할 수 있습니다.',
  startLabel: '퀴즈 시작',
  playAgainLabel: '퀴즈 재경기',
  rankSuffix: '확정',
  kind: 'quiz',
});
