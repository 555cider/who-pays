import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'sumo',
  name: '밀어내기 씨름판',
  emoji: '🥊',
  tagline: '줄어드는 벌칙 링, 끝까지 링에 남는 사람이 당첨',
  howTo:
    '간식들이 시간이 갈수록 좁아지는 둥근 링 위에서 서로 들이받습니다. 끝까지 링에 남은 마지막 1인이 당첨 등수를 받습니다. 꼴등 내기면 링 밖으로 나가는 순서대로 1등부터 안전하게 탈출하고, 1등 내기면 밀려난 순서대로 꼴등부터 탈락합니다. 중간 등수 내기는 먼저 밀려난 사람들이 아래 등수로 탈락한 뒤 그다음부터 위 등수로 탈출합니다. 당첨 인원이 여럿이면 그 인원만 링에 남을 때 끝나고, 남은 사람이 함께 당첨입니다. 당첨 인원보다 한 명 많이 남으면 마주 선 채 결승이 시작되고, 링이 더 빨리 좁아집니다.',
  startLabel: '씨름 시작',
  playAgainLabel: '씨름 재경기',
  rankSuffix: '확정',
  kind: 'luck',
  multiWinners: true,
});
