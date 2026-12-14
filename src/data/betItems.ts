import { BetItem, BetPackId, BetSettings } from '../types';
import { josa } from '../utils/josa';
import { MAX_WINNERS } from '../utils/bet';
import { readJson, STORAGE_KEYS, writeJson } from './storage';

const task = (emoji: string, name: string): BetItem => ({ emoji, name, kind: 'task' });

export interface BetPack {
  id: BetPackId;
  /** Name on the set switch */
  label: string;
  /** Name of the bet field above the switch */
  field: string;
  placeholder: string;
  items: BetItem[];
}

export const BET_PACKS: readonly BetPack[] = [
  {
    id: 'food',
    label: '음식',
    field: '쏠 것',
    placeholder: '예: 붕어빵',
    items: [
      { emoji: '🍦', name: '아이스크림' },
      { emoji: '☕', name: '커피' },
      { emoji: '🍪', name: '간식' },
      { emoji: '🍗', name: '치킨' },
      { emoji: '🍱', name: '점심' },
      { emoji: '🍢', name: '떡볶이' },
      { emoji: '🍕', name: '피자' },
    ],
  },
  {
    id: 'home',
    label: '집',
    field: '벌칙',
    placeholder: '예: 이불 정리',
    items: [
      task('🍽️', '설거지'),
      task('♻️', '분리수거'),
      task('🗑️', '음식물 쓰레기'),
      task('👕', '빨래 개기'),
      task('🧹', '청소기 돌리기'),
      task('🚽', '화장실 청소'),
      task('🛒', '장보기'),
      task('💆', '안마 10분'),
    ],
  },
  {
    id: 'work',
    label: '회사',
    field: '벌칙',
    placeholder: '예: 복사 심부름',
    items: [
      task('☕', '커피 셔틀'),
      { emoji: '🍱', name: '점심' },
      { emoji: '🍪', name: '간식' },
      { emoji: '🍦', name: '아이스크림' },
      task('📝', '회의록 작성'),
      task('📍', '회식 장소 잡기'),
      task('🧃', '탕비실 정리'),
    ],
  },
  {
    id: 'party',
    label: '모임',
    field: '벌칙',
    placeholder: '예: 막춤 한 번',
    items: [
      task('🎤', '노래 한 소절'),
      task('🥂', '건배사'),
      task('😘', '애교 한 번'),
      task('🎭', '성대모사'),
      task('🏪', '편의점 심부름'),
      { emoji: '🍻', name: '2차 계산' },
      { emoji: '🚕', name: '택시비' },
      task('🧹', '뒷정리'),
    ],
  },
];

export const CUSTOM_ITEM_EMOJI = '🎁';
export const BET_ITEM_MAX = 10;

export function betPack(id: BetPackId): BetPack {
  return BET_PACKS.find((p) => p.id === id) ?? BET_PACKS[0];
}

/** A preset of the set, matched by name and emoji */
export function isPackPreset(pack: BetPack, item: BetItem): boolean {
  return pack.items.some((p) => p.name === item.name && p.emoji === item.emoji);
}

/** Names that read as something to drink or eat (a treat, whatever the set) */
const DRINK_WORDS = /커피|라떼|음료|주스|맥주|스무디|에이드|차$/;
const FOOD_WORDS = /아이스크림|간식|치킨|점심|저녁|피자|빵|떡볶이|과자|케이크|밥|식사/;
/** Names that read as a chore even with food in them: 저녁 준비, 커피 타기, 점심 주문, 빵 사오기 */
const CHORE_WORDS = /기$|하기|준비|주문|심부름|셔틀|차리|사오|타오|당번|정리|청소|설거지|세차/;

/**
 * Typed-in item: a preset of the same name in any set (this set first), else a treat when the name is food or a
 * drink and not a chore, else the set's default (a treat in the food set, a task elsewhere)
 */
export function customBetItem(packId: BetPackId, text: string): BetItem {
  const name = text.trim().slice(0, BET_ITEM_MAX);
  const packs = [betPack(packId), ...BET_PACKS.filter((p) => p.id !== packId)];
  for (const pack of packs) {
    const preset = pack.items.find((p) => p.name === name);
    if (preset) return preset;
  }
  const treat = packId === 'food' || (!CHORE_WORDS.test(name) && (DRINK_WORDS.test(name) || FOOD_WORDS.test(name)));
  if (treat) return { emoji: CUSTOM_ITEM_EMOJI, name };
  return { emoji: CUSTOM_ITEM_EMOJI, name, kind: 'task' };
}

/** Picks an item in the current set and remembers it for that set */
export function pickBetItem(bet: BetSettings, item: BetItem): BetSettings {
  return { ...bet, item, picks: { ...bet.picks, [bet.pack]: item } };
}

/** Switches the set: its last pick comes back, or its first item */
export function switchBetPack(bet: BetSettings, packId: BetPackId): BetSettings {
  if (packId === bet.pack) return bet;
  const item = bet.picks[packId] ?? betPack(packId).items[0];
  return { ...bet, pack: packId, item, picks: { ...bet.picks, [bet.pack]: bet.item, [packId]: item } };
}

const DEFAULT_BET: BetSettings = {
  targetRank: 'last',
  winners: 1,
  item: BET_PACKS[0].items[0],
  pack: 'food',
  picks: {},
};

const PACK_IDS = BET_PACKS.map((p) => p.id);
const isPackId = (v: unknown): v is BetPackId => PACK_IDS.includes(v as BetPackId);

function readItem(raw: unknown): BetItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { emoji?: unknown; name?: unknown; kind?: unknown };
  if (typeof r.name !== 'string' || !r.name.trim()) return null;
  const item: BetItem = {
    emoji: typeof r.emoji === 'string' ? r.emoji : CUSTOM_ITEM_EMOJI,
    name: r.name.trim().slice(0, BET_ITEM_MAX),
  };
  if (r.kind === 'task') item.kind = 'task';
  return item;
}

/**
 * Saved bet; a save from before the sets (`{ targetRank, item }`) reads as a food-set treat, as it was, and one from
 * before 당첨 인원 as one winner
 */
export function loadBet(): BetSettings {
  const raw = readJson(STORAGE_KEYS.bet) as {
    targetRank?: unknown;
    winners?: unknown;
    item?: unknown;
    pack?: unknown;
    picks?: unknown;
  } | null;
  if (!raw || typeof raw !== 'object') return DEFAULT_BET;
  const rank =
    raw.targetRank === 'last' || (Number.isInteger(raw.targetRank) && (raw.targetRank as number) >= 1)
      ? (raw.targetRank as number | 'last')
      : 'last';
  const pack = isPackId(raw.pack) ? raw.pack : 'food';
  const item = readItem(raw.item) ?? betPack(pack).items[0];
  const picks: BetSettings['picks'] = {};
  if (raw.picks && typeof raw.picks === 'object') {
    for (const id of PACK_IDS) {
      const pick = readItem((raw.picks as Record<string, unknown>)[id]);
      if (pick) picks[id] = pick;
    }
  }
  const winners =
    Number.isInteger(raw.winners) && (raw.winners as number) >= 1 && (raw.winners as number) <= MAX_WINNERS
      ? (raw.winners as number)
      : 1;
  return { targetRank: rank, winners, item, pack, picks };
}

export function saveBet(bet: BetSettings) {
  writeJson(STORAGE_KEYS.bet, bet);
}

export const isTask = (item: BetItem) => item.kind === 'task';

/** Who the bet lands on: 쏘는 사람 for a treat, 하는 사람 for a task */
export function payerRole(item: BetItem): string {
  return isTask(item) ? '하는 사람' : '쏘는 사람';
}

/** Verb closing the lobby summary: "…이 🍽️ 설거지를 합니다" */
export function betVerb(item: BetItem, winners = 1): string {
  if (winners > 1) return isTask(item) ? '함께 합니다' : '나눠 쏩니다';
  return isTask(item) ? '합니다' : '쏩니다';
}

/**
 * Lobby summary after the rank: "🍦 아이스크림을 쏩니다", "🍽️ 설거지를 합니다"; for several winners "☕ 커피를 나눠
 * 쏩니다", "🍽️ 설거지를 함께 합니다"
 */
export function betObject(item: BetItem, winners = 1): string {
  return `${item.emoji} ${item.name}${josa(item.name, '을', '를')} ${betVerb(item, winners)}`;
}

/** Result head after the emoji: "아이스크림 쏘는 사람", "설거지 당첨"; for several winners "커피 쏘는 사람 2명" */
export function resultTitle(item: BetItem, winners = 1): string {
  const title = isTask(item) ? `${item.name} 당첨` : `${item.name} ${payerRole(item)}`;
  return winners > 1 ? `${title} ${winners}명` : title;
}

/** Reveal overlay lead after the rank: "아이스크림 쏘는 사람은...", "설거지 당첨 2명은..." */
export function revealLead(item: BetItem, winners = 1): string {
  return `${resultTitle(item, winners)}은...`;
}

/** How several winners share it: "둘이 나눠 냄", "셋이 함께 설거지" */
export function shareLine(item: BetItem, winners: number): string {
  const who = winners === 2 ? '둘이' : winners === 3 ? '셋이' : `${winners}명이`;
  return isTask(item) ? `${who} 함께 ${item.name}` : `${who} 나눠 냄`;
}

/** Line to the loser: 잘 부탁합니다 for a task, 마시겠습니다 for drinks, 먹겠습니다 for food, a plain thanks otherwise */
export function thanksLine(item: BetItem): string {
  if (isTask(item)) return '잘 부탁합니다!';
  if (DRINK_WORDS.test(item.name)) return '잘 마시겠습니다!';
  if (FOOD_WORDS.test(item.name)) return '잘 먹겠습니다!';
  return '감사합니다!';
}

/** Rank as people say it: 1등 … 꼴등. */
export function rankWord(rank: number, total: number): string {
  return rank === total && total > 1 ? '꼴등' : `${rank}등`;
}

/** Paying ranks as people say them: 3등, 꼴등, or for several 1·2등, 1~3등, 꼴등 2명 */
export function groupWord(start: number, count: number, total: number): string {
  if (count <= 1) return rankWord(start, total);
  if (start + count - 1 >= total) return `꼴등 ${count}명`;
  const end = start + count - 1;
  return count === 2 ? `${start}·${end}등` : `${start}~${end}등`;
}

/** Who pays in a fixed-loser game (`GameMeta.fixedLoser`): 폭탄 터진 사람, or for several 폭탄 터진 사람 2명 */
export function fixedLoserWord(fixedLoser: string, count: number): string {
  return count > 1 ? `${fixedLoser} ${count}명` : fixedLoser;
}
