/**
 * Every board game, in lobby order. Adding one: a folder `src/board/<id>/` with `engine.ts` (pure TS: no DOM, no
 * timers, randomness only through an `Rng` argument) and its view, an entry here and its view in `index.ts`.
 */
import type { BoardOption } from './types';

export interface BoardMeta<Id extends string = string> {
  id: Id;
  name: string;
  emoji: string;
  /** One line on the picker card */
  tagline: string;
  /** Rules shown in the rules modal */
  howTo: string;
  /** Team counts the lobby offers (each team needs at least one member) */
  teamCounts: readonly number[];
  /** Fewest selected members the game starts with (1 = a computer takes the other side) */
  minPlayers: number;
  startLabel: string;
  options?: readonly BoardOption[];
}

function defineBoard<const Id extends string>(meta: BoardMeta<Id>): BoardMeta<Id> {
  return meta;
}

const TURN_TIME: BoardOption = {
  id: 'turnTime',
  label: '한 수 제한 시간',
  choices: [
    { value: 0, label: '없음' },
    { value: 10, label: '10초' },
    { value: 15, label: '15초' },
    { value: 30, label: '30초' },
  ],
  default: 15,
};

const LEVEL: BoardOption = {
  id: 'level',
  label: '컴퓨터 난이도',
  choices: [
    { value: 1, label: '쉬움' },
    { value: 2, label: '보통' },
    { value: 3, label: '어려움' },
  ],
  default: 2,
  soloOnly: true,
};

export const BOARD_GAMES = [
  defineBoard({
    id: 'yutnori',
    name: '윷놀이',
    emoji: '🪵',
    tagline: '말 2~4개, 업기·잡기·지름길까지 정식 규칙',
    howTo:
      '팀마다 말 2~4개(시작 전에 고름)로, 팀원이 돌아가며 윷을 던집니다. 실물 윷을 고르면 탁자에서 던진 뒤 나온 결과를 화면에서 누릅니다(숫자 키 1부터 차례로). 윷·모가 나오거나 남의 말을 잡으면 한 번 더 던지고, 나온 결과를 모두 던진 뒤 원하는 순서로 말에 씁니다. 같은 팀 말이 한 칸에 서면 업어서 함께 움직이고, 남의 말이 선 칸에 멈추면 잡아서 출발점으로 돌려보냅니다. 모·뒷모·방에 멈추면 지름길로 갑니다. 백도는 한 칸 뒤로 가고, 판에 말이 없으면 버립니다. 낙을 켜면 윷가락이 멍석 밖으로 떨어진 던짐은 무효이고 한 번 더도 없습니다. 말을 모두 먼저 들여보낸 팀이 1등이고 경기는 거기서 끝나며, 나머지 팀은 들어온 말 수, 같으면 남은 칸 수로 순위를 정합니다.',
    teamCounts: [2, 3, 4],
    minPlayers: 2,
    startLabel: '윷놀이 시작',
    options: [
      {
        id: 'pieces',
        label: '말 개수',
        choices: [
          { value: 2, label: '2개' },
          { value: 3, label: '3개' },
          { value: 4, label: '4개' },
        ],
        default: 4,
      },
      {
        id: 'sticks',
        label: '윷',
        choices: [
          { value: 0, label: '화면 윷' },
          { value: 1, label: '실물 윷' },
        ],
        default: 0,
      },
      {
        id: 'nak',
        label: '낙',
        choices: [
          { value: 0, label: '없음' },
          { value: 1, label: '있음' },
        ],
        default: 0,
      },
    ],
  }),
  defineBoard({
    id: 'diamond',
    name: '다이아몬드 게임',
    emoji: '💎',
    tagline: '별 모양 판, 말을 건너뛰어 맞은편 끝까지',
    howTo:
      '차례마다 말 하나를 옆 칸으로 옮기거나, 바로 옆 말을 건너뛰어 그 너머 빈 칸으로 갑니다. 건너뛰기는 이어서 여러 번 할 수 있습니다. 내 진영의 말을 맞은편 진영으로 모두 옮기면 도착이고, 한 팀이 도착하면 경기가 끝납니다. 나머지 팀은 목표 진영까지 남은 거리가 짧은 순서로 순위를 정합니다. 목표 진영에 한 번도 움직이지 않은 상대 말이 있으면, 그 팀이 20수 이상 둔 뒤부터 그 칸은 채운 것으로 칩니다. 200바퀴가 지나도록 아무도 도착하지 못하면 그때 남은 거리로 순위를 정하고 끝납니다. 팀원은 한 수씩 돌아가며 두고, 다음 사람이 말을 고르기 전까지 직전 한 수를 무를 수 있습니다. 한 수 제한 시간을 정하면 시간이 다 된 팀은 목표 진영까지 남은 거리를 가장 줄이는 수로 자동 이동하고(무를 수 없음), 팀마다 한 번 30초 작전 타임으로 상의할 수 있습니다.',
    teamCounts: [2, 3, 4, 6],
    minPlayers: 2,
    startLabel: '다이아몬드 게임 시작',
    options: [
      {
        id: 'pieces',
        label: '말 개수',
        choices: [
          { value: 6, label: '6개' },
          { value: 10, label: '10개' },
        ],
        default: 6,
      },
      {
        ...TURN_TIME,
        choices: [
          { value: 0, label: '없음' },
          { value: 30, label: '30초' },
          { value: 60, label: '60초' },
        ],
        default: 0,
      },
    ],
  }),
  defineBoard({
    id: 'four',
    name: '4목',
    emoji: '🔴',
    tagline: '세운 판에 돌을 떨어뜨려 넷을 먼저 잇기',
    howTo:
      '두 팀이 번갈아 열을 골라 돌을 떨어뜨립니다. 돌은 그 열의 맨 아래 빈 칸에 놓입니다. 가로·세로·대각선으로 넷을 먼저 이은 팀이 이기고, 판이 다 차면 무승부입니다. 팀원은 한 수씩 돌아가며 두고, 팀마다 한 번 30초 작전 타임으로 상의할 수 있습니다. 다음 사람이 두기 전까지 직전 한 수를 무를 수 있고(컴퓨터와 두면 내 수와 컴퓨터 수를 함께, 횟수 제한 없이), 팀마다 한 번 훈수로 컴퓨터가 고른 자리를 잠깐 볼 수 있습니다. 혼자면 컴퓨터가 상대하고, 난이도는 쉬움·보통·어려움 중에서 고릅니다.',
    teamCounts: [2],
    minPlayers: 1,
    startLabel: '4목 시작',
    options: [TURN_TIME, LEVEL],
  }),
  defineBoard({
    id: 'omok',
    name: '오목',
    emoji: '⚫',
    tagline: '흑백 번갈아 다섯을 먼저 잇기',
    howTo:
      '두 팀이 흑·백으로 번갈아 판의 빈 점에 돌을 놓고, 흑이 먼저 둡니다. 가로·세로·대각선으로 다섯 이상을 먼저 이은 팀이 이기고, 판이 다 차면 무승부입니다. 열린 삼을 한 수에 둘 만드는 삼삼은 흑·백 모두 둘 수 없고, 그 자리는 ✕로 표시됩니다. 팀원은 한 수씩 돌아가며 두고, 팀마다 한 번 30초 작전 타임으로 상의할 수 있습니다. 다음 사람이 두기 전까지 직전 한 수를 무를 수 있고(컴퓨터와 두면 내 수와 컴퓨터 수를 함께, 횟수 제한 없이), 팀마다 한 번 훈수로 컴퓨터가 고른 자리를 잠깐 볼 수 있습니다. 혼자면 컴퓨터가 상대하고, 난이도는 쉬움·보통·어려움 중에서 고릅니다.',
    teamCounts: [2],
    minPlayers: 1,
    startLabel: '오목 시작',
    options: [{ ...TURN_TIME, default: 30 }, LEVEL],
  }),
] as const;

export type BoardGameId = (typeof BOARD_GAMES)[number]['id'];

export const DEFAULT_BOARD_GAME: BoardGameId = 'yutnori';

export function getBoardGame(id: BoardGameId): BoardMeta<BoardGameId> {
  return BOARD_GAMES.find((g) => g.id === id) ?? BOARD_GAMES[0];
}

export function isBoardGameId(value: unknown): value is BoardGameId {
  return BOARD_GAMES.some((g) => g.id === value);
}

/** Every option at its default, overridden by saved values that are still valid choices */
export function optionValues(meta: BoardMeta, saved: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const src = saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {};
  for (const o of meta.options ?? []) {
    const v = src[o.id];
    out[o.id] = typeof v === 'number' && o.choices.some((c) => c.value === v) ? v : o.default;
  }
  return out;
}
