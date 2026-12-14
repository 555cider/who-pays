import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { BetSettings, GameId, GameResult, Participant } from '../types';
import { isGameId, recordText } from '../games/registry';
import { betGroup, type BetGroup, inGroup, MAX_WINNERS } from '../utils/bet';
import { ACCESSORIES, CATCHPHRASE_MAX, CHARACTERS, MEMBER_COLOR_IDS, NAME_MAX } from './roster';

/*
 * A finished bet result in a link (`<public address>#result=<code>`), so the TV can hand it to a phone through a QR
 * code. Like `#members=`, the hash never reaches the host: the names stay in the link.
 *
 * Code: deflate-raw of a short JSON array, in base32 (A-Z 2-7, the QR alphanumeric set, so the code takes fewer
 * modules than base64 would). Array, version 1:
 *   [1, game id, minutes since 2026-01-01 UTC, paying ranks, item emoji, item name, task 0|1, 1st's catchphrase, ...rows]
 *   paying ranks = the rank (one winner) or [first rank, count] (2~3 winners)
 *   row = [name, character no., color no., accessory no., record text, rank (only when not its place in the list)]
 * Characters, colors and accessories travel as their place in the roster lists, so those lists only ever grow at the
 * end (resultLink.test.ts pins them).
 */

const KEY = 'result';
export const RESULT_LINK_VERSION = 1;
/** Published app the QR code opens (the TV app itself has no address a phone can reach) */
export const PUBLIC_URL: string = import.meta.env.VITE_PUBLIC_URL || 'https://555cider.github.io/who-pays/';
const EPOCH = Date.UTC(2026, 0, 1);
const MAX_ROWS = 64;
/** Longest code read (a 12-member code is ~400 characters) and largest JSON it may unpack to: a small code that
 * inflates to megabytes (a deflate bomb) is turned away before it is parsed */
const MAX_CODE = 4000;
const MAX_JSON = 64 * 1024;
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const CHARACTER_IDS = CHARACTERS.map((c) => c.id);
const ACCESSORY_IDS = ACCESSORIES.map((a) => a.id);

/** A result as read back from a link */
export interface SharedResult {
  gameId: GameId;
  /** When the game ended (ms, to the minute) */
  at: number;
  results: GameResult[];
  betSettings: BetSettings;
  /** The ranks that paid, as the TV decided them (not worked out again under this build's rules) */
  group: BetGroup;
}

export type ResultLinkRead =
  | { ok: true; result: SharedResult }
  /** damaged: not a code this app made; version: a newer link format; game: a game this app doesn't have */
  | { ok: false; reason: 'damaged' | 'version' | 'game' };

export function toBase32(bytes: Uint8Array): string {
  let out = '';
  let buf = 0;
  let bits = 0;
  for (const b of bytes) {
    buf = ((buf << 8) | b) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += B32[(buf >> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) out += B32[(buf << (5 - bits)) & 31];
  return out;
}

function fromBase32(s: string): Uint8Array {
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (const ch of s) {
    const v = B32.indexOf(ch);
    if (v < 0) throw new Error('not base32');
    buf = ((buf << 5) | v) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((buf >> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

/** The code after `#result=` */
export function encodeResult(gameId: GameId, results: readonly GameResult[], bet: BetSettings, at: number): string {
  const group = betGroup(gameId, bet, results.length);
  const first = results.find((r) => r.rank === 1);
  const rows = results.map((r, i) => {
    const p = r.participant;
    const row: (string | number)[] = [
      p.name,
      Math.max(0, CHARACTER_IDS.indexOf(p.character)),
      Math.max(0, MEMBER_COLOR_IDS.indexOf(p.color)),
      Math.max(0, ACCESSORY_IDS.indexOf(p.accessory ?? 'none')),
      recordText(r),
    ];
    if (r.rank !== i + 1) row.push(r.rank);
    return row;
  });
  const item = bet.item;
  const arr = [
    RESULT_LINK_VERSION,
    gameId,
    Math.max(0, Math.round((at - EPOCH) / 60000)),
    group.count > 1 ? [group.start, group.count] : group.start,
    item.emoji,
    item.name,
    item.kind === 'task' ? 1 : 0,
    first?.participant.catchphrase ?? '',
    ...rows,
  ];
  return toBase32(deflateSync(strToU8(JSON.stringify(arr)), { level: 9 }));
}

/** Link that opens this result on the published app */
export function resultLink(
  gameId: GameId,
  results: readonly GameResult[],
  bet: BetSettings,
  at: number,
  base = PUBLIC_URL,
): string {
  return `${base.split('#')[0]}#${KEY}=${encodeResult(gameId, results, bet, at)}`;
}

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

/** Reads a code; never throws */
export function decodeResult(code: string): ResultLinkRead {
  const damaged = { ok: false, reason: 'damaged' } as const;
  let arr: unknown;
  const text = code.trim().toUpperCase();
  if (text.length > MAX_CODE) return damaged;
  try {
    // A fixed buffer one byte past the limit: fflate stops writing at its end, so a full buffer means too much
    const json = inflateSync(fromBase32(text), { out: new Uint8Array(MAX_JSON + 1) });
    if (json.length > MAX_JSON) return damaged;
    arr = JSON.parse(strFromU8(json));
  } catch {
    return damaged;
  }
  if (!Array.isArray(arr) || !isInt(arr[0], 1, 1e6)) return damaged;
  if (arr[0] !== RESULT_LINK_VERSION) return { ok: false, reason: 'version' };
  const [, gameId, minutes, rank, emoji, name, task, phrase, ...rows] = arr;
  if (!isText(gameId, 40)) return damaged;
  if (!isGameId(gameId)) return { ok: false, reason: 'game' };
  if (!isInt(minutes, 0, 1e9) || !isText(emoji, 16) || !isText(name, 40) || !isText(phrase, 100)) return damaged;
  if (task !== 0 && task !== 1) return damaged;
  if (rows.length < 1 || rows.length > MAX_ROWS) return damaged;
  const pay = Array.isArray(rank) ? rank : [rank, 1];
  const [start, count] = pay as unknown[];
  if (pay.length !== 2 || !isInt(count, 1, MAX_WINNERS) || !isInt(start, 1, rows.length - count + 1)) return damaged;
  if (Array.isArray(rank) && count === 1) return damaged;
  const group: BetGroup = { start, count };

  const results: GameResult[] = [];
  for (const [i, row] of rows.entries()) {
    if (!Array.isArray(row) || row.length < 5 || row.length > 6) return damaged;
    const [who, ch, col, acc, record, place = i + 1] = row as unknown[];
    if (!isText(who, 100) || !who || !isText(record, 100) || !isInt(place, 1, rows.length)) return damaged;
    if (!isInt(ch, 0, 1e4) || !isInt(col, 0, 1e4) || !isInt(acc, 0, 1e4)) return damaged;
    // A number from a newer app's longer list falls back like a removed one in saved members
    const accessory = ACCESSORY_IDS[acc] ?? 'none';
    const participant: Participant = {
      id: `r-${i}`,
      name: who.slice(0, NAME_MAX),
      character: CHARACTER_IDS[ch] ?? CHARACTER_IDS[0],
      color: MEMBER_COLOR_IDS[col] ?? 'slate',
      accessory: accessory === 'none' ? undefined : accessory,
      selected: false,
    };
    results.push({ rank: place, participant, finishTime: 0, recordLabel: record });
  }
  const first = results.find((r) => r.rank === 1);
  if (first && phrase) first.participant.catchphrase = phrase.slice(0, CATCHPHRASE_MAX);

  const item = { emoji, name, ...(task === 1 ? { kind: 'task' as const } : {}) };
  // Several winners: the first ones (a rank pick) or the last ones (꼴등)
  const targetRank = count === 1 ? start : start === 1 ? 1 : 'last';
  const pack = task === 1 ? 'home' : 'food';
  const betSettings: BetSettings = { targetRank, winners: count, item, pack, picks: {} };
  // The paying ranks must name someone (ties can leave a rank empty)
  if (!results.some((r) => inGroup(group, r.rank))) return damaged;
  return { ok: true, result: { gameId, at: EPOCH + minutes * 60000, results, betSettings, group } };
}

/** The result carried by a URL hash, or null when it carries none */
export function readResultHash(hash: string): ResultLinkRead | null {
  const code = new URLSearchParams(hash.replace(/^#/, '')).get(KEY);
  return code === null ? null : decodeResult(code);
}

/** Drops the result from the address bar (home from the result page) */
export function clearResultHash(): void {
  history.replaceState(history.state, '', `${location.pathname}${location.search}`);
}
