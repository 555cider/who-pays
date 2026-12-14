import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BetSettings } from '../types';
import {
  BET_PACKS,
  betObject,
  betPack,
  betVerb,
  customBetItem,
  fixedLoserWord,
  groupWord,
  loadBet,
  payerRole,
  pickBetItem,
  resultTitle,
  revealLead,
  saveBet,
  shareLine,
  switchBetPack,
  thanksLine,
} from './betItems';
import { STORAGE_KEYS } from './storage';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

const dishes = betPack('home').items[0];
const iceCream = betPack('food').items[0];

describe('saved bet', () => {
  it('reads a save from before the sets as a food-set treat', () => {
    store.set(STORAGE_KEYS.bet, JSON.stringify({ targetRank: 2, item: { emoji: '☕', name: '커피' } }));
    expect(loadBet()).toEqual({
      targetRank: 2,
      winners: 1,
      item: { emoji: '☕', name: '커피' },
      pack: 'food',
      picks: {},
    });
  });

  it('keeps a typed-in item from an old save', () => {
    store.set(STORAGE_KEYS.bet, JSON.stringify({ targetRank: 'last', item: { emoji: '🎁', name: '  라면  ' } }));
    expect(loadBet().item).toEqual({ emoji: '🎁', name: '라면' });
  });

  it('reads a save from before 당첨 인원 as one winner', () => {
    store.set(STORAGE_KEYS.bet, JSON.stringify({ targetRank: 'last', item: iceCream, pack: 'food', picks: {} }));
    expect(loadBet().winners).toBe(1);
    store.set(STORAGE_KEYS.bet, JSON.stringify({ targetRank: 'last', winners: 2.5, item: iceCream }));
    expect(loadBet().winners).toBe(1);
  });

  it('round-trips set, task kind and per-set picks', () => {
    const bet: BetSettings = {
      targetRank: 'last',
      winners: 3,
      item: dishes,
      pack: 'home',
      picks: { home: dishes, food: { emoji: '🍕', name: '피자' } },
    };
    saveBet(bet);
    expect(loadBet()).toEqual(bet);
  });

  it('drops unknown sets, kinds and broken picks', () => {
    store.set(
      STORAGE_KEYS.bet,
      JSON.stringify({
        targetRank: 0,
        winners: 4,
        item: { emoji: '🍽️', name: '설거지', kind: 'chore' },
        pack: 'gym',
        picks: { home: { name: '' }, party: { emoji: '🥂', name: '건배사', kind: 'task' }, gym: dishes },
      }),
    );
    expect(loadBet()).toEqual({
      targetRank: 'last',
      winners: 1,
      item: { emoji: '🍽️', name: '설거지' },
      pack: 'food',
      picks: { party: { emoji: '🥂', name: '건배사', kind: 'task' } },
    });
  });
});

describe('switching sets', () => {
  const start: BetSettings = { targetRank: 'last', winners: 1, item: iceCream, pack: 'food', picks: {} };

  it('starts a set on its first item, then brings back its last pick', () => {
    const home = switchBetPack(start, 'home');
    expect(home.item).toEqual(dishes);
    const trash = betPack('home').items[2];
    const picked = pickBetItem(home, trash);
    const food = switchBetPack(picked, 'food');
    expect(food.item).toEqual(iceCream);
    expect(switchBetPack(food, 'home').item).toEqual(trash);
  });

  it('remembers a typed-in item for its set', () => {
    const party = switchBetPack(start, 'party');
    const typed = pickBetItem(party, customBetItem('party', '막춤'));
    const back = switchBetPack(switchBetPack(typed, 'work'), 'party');
    expect(back.item).toEqual({ emoji: '🎁', name: '막춤', kind: 'task' });
  });

  it('types in a preset of any set by name, else a treat for food or drink, else the set default', () => {
    // A preset of the same name, this set first and then the others
    expect(customBetItem('work', '커피 셔틀')).toEqual({ emoji: '☕', name: '커피 셔틀', kind: 'task' });
    expect(customBetItem('work', '치킨')).toEqual({ emoji: '🍗', name: '치킨' });
    expect(customBetItem('party', '  피자 ')).toEqual({ emoji: '🍕', name: '피자' });
    expect(customBetItem('food', '설거지')).toEqual({ emoji: '🍽️', name: '설거지', kind: 'task' });
    // Food or drink words make a treat in any set
    expect(customBetItem('work', '라떼')).toEqual({ emoji: '🎁', name: '라떼' });
    expect(customBetItem('party', '붕어빵')).toEqual({ emoji: '🎁', name: '붕어빵' });
    expect(customBetItem('home', '저녁 식사')).toEqual({ emoji: '🎁', name: '저녁 식사' });
    // ...unless the name is a chore with food in it
    expect(customBetItem('home', '저녁 준비')).toEqual({ emoji: '🎁', name: '저녁 준비', kind: 'task' });
    expect(customBetItem('work', '커피 타기')).toEqual({ emoji: '🎁', name: '커피 타기', kind: 'task' });
    expect(customBetItem('work', '점심 주문')).toEqual({ emoji: '🎁', name: '점심 주문', kind: 'task' });
    expect(customBetItem('home', '세차')).toEqual({ emoji: '🎁', name: '세차', kind: 'task' });
    // Otherwise the set's default
    expect(customBetItem('food', '라면').kind).toBeUndefined();
    expect(customBetItem('work', '복사').kind).toBe('task');
    expect(customBetItem('party', '').kind).toBe('task');
  });

  it('every preset name fits the typed-in limit and is unique in its set', () => {
    for (const p of BET_PACKS) {
      expect(new Set(p.items.map((i) => i.name)).size).toBe(p.items.length);
      for (const i of p.items) expect(i.name.length).toBeLessThanOrEqual(10);
    }
  });
});

describe('wording by kind', () => {
  it('treat', () => {
    expect(payerRole(iceCream)).toBe('쏘는 사람');
    expect(betObject(iceCream)).toBe('🍦 아이스크림을 쏩니다');
    expect(resultTitle(iceCream)).toBe('아이스크림 쏘는 사람');
    expect(revealLead(iceCream)).toBe('아이스크림 쏘는 사람은...');
    expect(thanksLine(iceCream)).toBe('잘 먹겠습니다!');
    expect(thanksLine({ emoji: '☕', name: '커피' })).toBe('잘 마시겠습니다!');
    expect(thanksLine({ emoji: '🚕', name: '택시비' })).toBe('감사합니다!');
  });

  it('task', () => {
    expect(payerRole(dishes)).toBe('하는 사람');
    expect(betObject(dishes)).toBe('🍽️ 설거지를 합니다');
    expect(betObject(betPack('party').items[1])).toBe('🥂 건배사를 합니다');
    expect(resultTitle(dishes)).toBe('설거지 당첨');
    expect(revealLead(dishes)).toBe('설거지 당첨은...');
    // A chore whose name looks like food or drink is still a chore
    expect(thanksLine({ emoji: '🍽️', name: '설거지', kind: 'task' })).toBe('잘 부탁합니다!');
    expect(thanksLine({ emoji: '🍕', name: '피자 주문', kind: 'task' })).toBe('잘 부탁합니다!');
  });
});

describe('wording for several winners', () => {
  const coffee = { emoji: '☕', name: '커피' };

  it('names the paying ranks: one rank, the first ones, the last ones', () => {
    expect(groupWord(3, 1, 6)).toBe('3등');
    expect(groupWord(6, 1, 6)).toBe('꼴등');
    expect(groupWord(1, 2, 6)).toBe('1·2등');
    expect(groupWord(1, 3, 6)).toBe('1~3등');
    expect(groupWord(5, 2, 6)).toBe('꼴등 2명');
    expect(groupWord(4, 3, 6)).toBe('꼴등 3명');
  });

  it("names a fixed-loser game's payers with the head count for several", () => {
    expect(fixedLoserWord('폭탄 터진 사람', 1)).toBe('폭탄 터진 사람');
    expect(fixedLoserWord('폭탄 터진 사람', 2)).toBe('폭탄 터진 사람 2명');
  });

  it('treat: shared, 둘이·셋이', () => {
    expect(betObject(coffee, 2)).toBe('☕ 커피를 나눠 쏩니다');
    expect(betVerb(coffee, 3)).toBe('나눠 쏩니다');
    expect(betVerb(dishes, 2)).toBe('함께 합니다');
    expect(betVerb(dishes)).toBe('합니다');
    expect(resultTitle(coffee, 2)).toBe('커피 쏘는 사람 2명');
    expect(revealLead(coffee, 3)).toBe('커피 쏘는 사람 3명은...');
    expect(shareLine(coffee, 2)).toBe('둘이 나눠 냄');
    expect(shareLine(coffee, 3)).toBe('셋이 나눠 냄');
  });

  it('task: done together', () => {
    expect(betObject(dishes, 2)).toBe('🍽️ 설거지를 함께 합니다');
    expect(resultTitle(dishes, 2)).toBe('설거지 당첨 2명');
    expect(shareLine(dishes, 2)).toBe('둘이 함께 설거지');
    expect(shareLine(dishes, 3)).toBe('셋이 함께 설거지');
  });

  it('one winner reads as before', () => {
    expect(betObject(coffee, 1)).toBe(betObject(coffee));
    expect(resultTitle(dishes, 1)).toBe('설거지 당첨');
  });
});
