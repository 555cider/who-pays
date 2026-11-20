import { BetItem, BetSettings } from '../types';
import { readJson, STORAGE_KEYS, writeJson } from './storage';

export const BET_PRESETS: BetItem[] = [
  { emoji: '🍦', name: '아이스크림' },
  { emoji: '☕', name: '커피' },
  { emoji: '🍪', name: '간식' },
  { emoji: '🍗', name: '치킨' },
  { emoji: '🍱', name: '점심' },
];

export const CUSTOM_ITEM_EMOJI = '🎁';
export const BET_ITEM_MAX = 10;

const DEFAULT_BET: BetSettings = { targetRank: 'last', item: BET_PRESETS[0] };

export function loadBet(): BetSettings {
  const raw = readJson(STORAGE_KEYS.bet) as { targetRank?: unknown; item?: { emoji?: unknown; name?: unknown } } | null;
  if (!raw || typeof raw !== 'object') return DEFAULT_BET;
  const rank =
    raw.targetRank === 'last' || (Number.isInteger(raw.targetRank) && (raw.targetRank as number) >= 1)
      ? (raw.targetRank as number | 'last')
      : 'last';
  const item =
    raw.item && typeof raw.item.name === 'string' && raw.item.name.trim()
      ? {
          emoji: typeof raw.item.emoji === 'string' ? raw.item.emoji : CUSTOM_ITEM_EMOJI,
          name: raw.item.name.trim().slice(0, BET_ITEM_MAX),
        }
      : DEFAULT_BET.item;
  return { targetRank: rank, item };
}

export function saveBet(bet: BetSettings) {
  writeJson(STORAGE_KEYS.bet, bet);
}

/** 마시겠습니다 for drinks, 먹겠습니다 for food, a plain thanks for anything else typed in. */
export function thanksLine(item: BetItem): string {
  if (/커피|라떼|음료|주스|맥주|스무디|에이드|차$/.test(item.name)) return '잘 마시겠습니다!';
  if (/아이스크림|간식|치킨|점심|저녁|피자|빵|떡볶이|과자|케이크|밥|식사/.test(item.name)) return '잘 먹겠습니다!';
  return '감사합니다!';
}

/** Rank as people say it: 1등 … 꼴등. */
export function rankWord(rank: number, total: number): string {
  return rank === total && total > 1 ? '꼴등' : `${rank}등`;
}
