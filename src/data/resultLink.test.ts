import { deflateSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { BetSettings, GameId, GameResult } from '../types';
import { betGroup, betLosers } from '../utils/bet';
import { ACCESSORIES, CHARACTERS, MEMBER_COLOR_IDS } from './roster';
import { decodeResult, encodeResult, readResultHash, resultLink, toBase32 } from './resultLink';

const AT = Date.UTC(2026, 11, 14, 12, 5);
const NAMES = ['민준', '서연', '박 팀장', '지우', '하준', '수아', '이 과장', '김 대리', '도윤', '채원', '현우', '예린'];
const DISHES: BetSettings = {
  targetRank: 'last',
  winners: 1,
  item: { emoji: '🍽️', name: '설거지', kind: 'task' },
  pack: 'home',
  picks: {},
};
const COFFEE_LAST2: BetSettings = {
  targetRank: 'last',
  winners: 2,
  item: { emoji: '☕', name: '커피' },
  pack: 'food',
  picks: {},
};
const DISHES_FIRST3: BetSettings = { ...DISHES, targetRank: 1, winners: 3 };
const COFFEE: BetSettings = { targetRank: 2, winners: 1, item: { emoji: '☕', name: '커피' }, pack: 'food', picks: {} };

function results(n: number): GameResult[] {
  return NAMES.slice(0, n).map((name, i) => ({
    rank: i + 1,
    finishTime: 10 + i,
    recordLabel: i % 3 === 0 ? undefined : `${i}번째 탈출`,
    participant: {
      id: `m-${i}`,
      name,
      character: CHARACTERS[(i * 5) % CHARACTERS.length].id,
      color: MEMBER_COLOR_IDS[i % MEMBER_COLOR_IDS.length],
      accessory: i % 2 ? ACCESSORIES[(i % (ACCESSORIES.length - 1)) + 1].id : undefined,
      catchphrase: i === 0 ? '운도 실력' : i === 3 ? '안 보이는 한마디' : undefined,
      selected: true,
    },
  }));
}

/** What the result screen draws from a result */
function shown(gameId: GameId, rs: readonly GameResult[], bet: BetSettings) {
  return {
    gameId,
    losers: betLosers(gameId, bet, rs).map((r) => r.participant.name),
    item: bet.item,
    rows: rs.map((r) => ({
      rank: r.rank,
      name: r.participant.name,
      character: r.participant.character,
      color: r.participant.color,
      accessory: r.participant.accessory,
      record: r.recordLabel ?? `${r.finishTime.toFixed(2)}초`,
      quote: r.rank === 1 ? r.participant.catchphrase : undefined,
    })),
  };
}

/** A hand-made payload, encoded like encodeResult */
const code = (arr: unknown) => toBase32(deflateSync(strToU8(JSON.stringify(arr)), { level: 9 }));

describe('result link', () => {
  it.each([
    ['bomb', 6, DISHES],
    ['bomb', 12, DISHES],
    ['race', 6, COFFEE],
    ['race', 12, COFFEE],
    ['race', 6, COFFEE_LAST2],
    ['ladder', 4, DISHES_FIRST3],
  ] as const)('carries a %s result of %i members there and back', (gameId, n, bet) => {
    const rs = results(n);
    const link = resultLink(gameId, rs, bet, AT, 'https://example.test/app/');
    expect(link.startsWith('https://example.test/app/#result=')).toBe(true);
    const read = readResultHash(new URL(link).hash);
    expect(read?.ok).toBe(true);
    if (!read?.ok) return;
    expect(read.result.at).toBe(AT);
    expect(read.result.group).toEqual(betGroup(gameId, bet, rs.length));
    expect(shown(read.result.gameId, read.result.results, read.result.betSettings)).toEqual(shown(gameId, rs, bet));
  });

  it('keeps a 12-member code inside the QR size the TV dialog was measured with', () => {
    // base32 code length for 12 members with long names and records (version 13 at error correction M held ~440 chars)
    expect(resultLink('bomb', results(12), DISHES, AT).length).toBeLessThan(460);
  });

  it('keeps tied ranks', () => {
    const rs = results(4).map((r, i) => ({ ...r, rank: i === 2 ? 2 : r.rank }));
    const read = decodeResult(encodeResult('race', rs, COFFEE, AT));
    expect(read.ok && read.result.results.map((r) => r.rank)).toEqual([1, 2, 2, 4]);
  });

  it('turns a damaged code into a reason instead of throwing', () => {
    const good = encodeResult('bomb', results(6), DISHES, AT);
    for (const bad of ['', '!!!', 'AAAA', good.slice(0, good.length / 2), `${good.slice(0, 20)}9${good.slice(21)}`]) {
      expect(decodeResult(bad)).toEqual({ ok: false, reason: 'damaged' });
    }
    expect(readResultHash('#result=')).toEqual({ ok: false, reason: 'damaged' });
    expect(readResultHash('#members=abc')).toBeNull();
    expect(readResultHash('')).toBeNull();
  });

  it('rejects well-formed payloads with impossible fields', () => {
    const row = ['민준', 0, 0, 0, '1등'];
    expect(decodeResult(code([1, 'race', 0, 1, '☕', '커피', 0, '']))).toEqual({ ok: false, reason: 'damaged' });
    expect(decodeResult(code([1, 'race', 0, 3, '☕', '커피', 0, '', row]))).toEqual({ ok: false, reason: 'damaged' });
    expect(decodeResult(code([1, 'race', 0, 1, '☕', '커피', 2, '', row]))).toEqual({ ok: false, reason: 'damaged' });
    expect(decodeResult(code([1, 'race', 0, 1, '☕', '커피', 0, '', ['', 0, 0, 0, 'x']]))).toEqual({
      ok: false,
      reason: 'damaged',
    });
    expect(decodeResult(code({ v: 1 }))).toEqual({ ok: false, reason: 'damaged' });
    expect(decodeResult(code([1, 'race', 0, 1, '☕', '커피', 0, '', row])).ok).toBe(true);
  });

  it('turns away an over-long code and one that inflates past the JSON limit', () => {
    expect(decodeResult('A'.repeat(4001))).toEqual({ ok: false, reason: 'damaged' });
    // ~1 MB of one byte deflates to well under the code limit
    const bomb = toBase32(deflateSync(new Uint8Array(1_000_000).fill(32), { level: 9 }));
    expect(bomb.length).toBeLessThan(4000);
    expect(decodeResult(bomb)).toEqual({ ok: false, reason: 'damaged' });
    // Just under the limit still reads: a valid payload padded with spaces
    const row = ['민준', 0, 0, 0, '1등'];
    const padded = `[1,"race",0,1,"☕","커피",0,"",${JSON.stringify(row)}]`.padEnd(60 * 1024, ' ');
    expect(decodeResult(toBase32(deflateSync(strToU8(padded), { level: 9 }))).ok).toBe(true);
  });

  it('keeps the paying rank the link carries, whatever the game rule says now', () => {
    // A fixed-loser game (the last pays) with rank 1 in the link: the phone shows rank 1, not the last
    const rows = [
      ['민준', 0, 0, 0, 'a'],
      ['서연', 1, 1, 0, 'b'],
      ['지우', 2, 2, 0, 'c'],
    ];
    const read = decodeResult(code([1, 'bomb', 0, 1, '☕', '커피', 0, '', ...rows]));
    expect(read.ok && read.result.group).toEqual({ start: 1, count: 1 });
    expect(read.ok && betLosers('bomb', read.result.betSettings, read.result.results)[0]?.rank).toBe(3);
  });

  it('carries several winners as [first rank, count] and reads them back as that bet', () => {
    const rows = [
      ['민준', 0, 0, 0, 'a'],
      ['서연', 1, 1, 0, 'b'],
      ['지우', 2, 2, 0, 'c'],
      ['하준', 3, 3, 0, 'd'],
    ];
    const last = decodeResult(code([1, 'race', 0, [3, 2], '☕', '커피', 0, '', ...rows]));
    expect(last.ok && last.result.group).toEqual({ start: 3, count: 2 });
    expect(last.ok && last.result.betSettings).toMatchObject({ targetRank: 'last', winners: 2 });
    const first = decodeResult(code([1, 'race', 0, [1, 3], '☕', '커피', 0, '', ...rows]));
    expect(first.ok && first.result.betSettings).toMatchObject({ targetRank: 1, winners: 3 });
    // past the last row, more than 3, a group of one written as a pair, a broken pair
    for (const pay of [[4, 2], [1, 4], [2, 1], [1], ['1', 2]]) {
      expect(decodeResult(code([1, 'race', 0, pay, '☕', '커피', 0, '', ...rows])).ok).toBe(false);
    }
  });

  it('rejects a paying rank no row holds', () => {
    // Tied 1st and 1st: nobody is 2nd
    const rows = [
      ['민준', 0, 0, 0, 'a', 1],
      ['서연', 1, 1, 0, 'b', 1],
    ];
    expect(decodeResult(code([1, 'race', 0, 2, '☕', '커피', 0, '', ...rows]))).toEqual({
      ok: false,
      reason: 'damaged',
    });
  });

  it('tells a link from a newer app version apart', () => {
    expect(decodeResult(code([2, 'race', 0, 1, '☕', '커피', 0, '', ['민준', 0, 0, 0, '1등']]))).toEqual({
      ok: false,
      reason: 'version',
    });
  });

  it('tells a game this app does not have apart', () => {
    expect(decodeResult(code([1, 'chess', 0, 1, '☕', '커피', 0, '', ['민준', 0, 0, 0, '1등']]))).toEqual({
      ok: false,
      reason: 'game',
    });
  });

  it('falls back for a character, color or accessory number a newer app added', () => {
    const read = decodeResult(code([1, 'race', 0, 1, '☕', '커피', 0, '', ['민준', 999, 999, 999, '1등']]));
    expect(read.ok && read.result.results[0].participant).toMatchObject({
      character: CHARACTERS[0].id,
      color: 'slate',
      accessory: undefined,
    });
  });
});

describe('roster lists the link numbers', () => {
  // Links carry these as positions: an app that reorders or removes one misreads every link made before.
  // Add new ones at the end of the list (and to the end of these arrays).
  it('keeps the characters in place', () => {
    const pinned = ['mandu', 'bungeo', 'ramen', 'onigiri', 'egg', 'pudding', 'milk', 'goguma', 'tangerine', 'toast'];
    pinned.push('strawberry', 'corn', 'broccoli', 'mushroom', 'potato', 'avocado');
    expect(CHARACTERS.map((c) => c.id).slice(0, pinned.length)).toEqual(pinned);
  });
  it('keeps the colors in place', () => {
    const pinned = ['red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink', 'slate'];
    expect(MEMBER_COLOR_IDS.slice(0, pinned.length)).toEqual(pinned);
  });
  it('keeps the accessories in place', () => {
    const pinned = ['none', 'sunglasses', 'glasses', 'cap', 'beanie', 'ribbon', 'headphones', 'flower', 'bowtie'];
    pinned.push('party');
    expect(ACCESSORIES.map((a) => a.id).slice(0, pinned.length)).toEqual(pinned);
  });
});
