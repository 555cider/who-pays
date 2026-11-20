import { defineGame } from '../meta';

export const meta = defineGame({
  id: 'rps',
  name: '단체 가위바위보',
  emoji: '✊',
  tagline: '둘씩 짝지어 동시에, 마지막은 운명의 결정전',
  howTo:
    '모두 둘씩 짝을 지어 동시에 가위바위보를 냅니다. 이긴 사람은 이긴 사람끼리, 진 사람은 진 사람끼리 다시 짝을 지어 겨루기를 반복해 전체 순위를 정합니다. 비기면 그 짝만 다시 내고, 짝이 없는 한 명은 부전승입니다(당첨 등수가 걸린 조에서는 당첨 등수 쪽에 남도록 부전패가 되기도 합니다). 당첨 등수를 가릴 두 명은 다른 순위가 모두 정해질 때까지 기다렸다가 마지막에 단둘이 「운명의 결정전」을 치릅니다.',
  startLabel: '가위바위보',
  playAgainLabel: '가위바위보 재경기',
  rankSuffix: '확정',
  kind: 'luck',
});
