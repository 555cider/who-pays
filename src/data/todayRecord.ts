/**
 * Today's record of who got stuck with what: one round per finished bet game (board games stay out), with everyone
 * it landed on (당첨 인원 2~3 puts several in one round). Counts and streaks are computed from the rounds. "Today" runs from 6 a.m. to 6 a.m. local time, so a night that goes on past
 * midnight stays one day; a record of an earlier day reads as empty.
 */
import type { BetItem, GameId } from '../types';
import { readJson, STORAGE_KEYS, writeJson } from './storage';

/** A day starts at this local hour */
export const DAY_START_HOUR = 6;

export interface RoundItem {
  emoji: string;
  name: string;
  kind?: BetItem['kind'];
}

export interface RoundLoser {
  memberId: string;
  /** Name at the time, kept for a member deleted since */
  name: string;
}

export interface TodayRound {
  /** Epoch ms the game finished */
  at: number;
  game: GameId;
  /** Who it landed on, best rank first (one or more) */
  losers: RoundLoser[];
  item: RoundItem;
}

export interface TodayRecord {
  /** Local date `YYYY-MM-DD` of (time − 6 h) */
  day: string;
  rounds: TodayRound[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The record day a moment belongs to: its local date, counted from 6 a.m. */
export function dayOf(time: number): string {
  const d = new Date(time - DAY_START_HOUR * 3_600_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Milliseconds from `now` to the start of the next record day (the next 6 a.m. local time) */
export function msToNextDay(now: number = Date.now()): number {
  const next = new Date(now);
  next.setHours(DAY_START_HOUR, 0, 0, 0);
  if (next.getTime() <= now) next.setDate(next.getDate() + 1);
  return next.getTime() - now;
}

export const emptyRecord = (now: number): TodayRecord => ({ day: dayOf(now), rounds: [] });

function isLoser(v: unknown): v is RoundLoser {
  const l = v as Record<string, unknown> | null;
  return !!l && typeof l === 'object' && typeof l.memberId === 'string' && typeof l.name === 'string';
}

/** A saved round, or null when malformed; a round saved before 당첨 인원 (`memberId`, `name`) has that one loser */
function readRound(v: unknown): TodayRound | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const item = r.item as Record<string, unknown> | null;
  if (typeof r.at !== 'number' || typeof r.game !== 'string') return null;
  if (!item || typeof item !== 'object' || typeof item.emoji !== 'string' || typeof item.name !== 'string') return null;
  const losers = Array.isArray(r.losers) ? r.losers.filter(isLoser) : isLoser(r) ? [r] : [];
  if (!losers.length) return null;
  return {
    at: r.at,
    game: r.game as GameId,
    losers: losers.map((l) => ({ memberId: l.memberId, name: l.name })),
    item: item as unknown as RoundItem,
  };
}

/** Saved record of today; empty when missing, malformed or from an earlier day */
export function loadToday(now: number = Date.now()): TodayRecord {
  const saved = readJson(STORAGE_KEYS.today) as { day?: unknown; rounds?: unknown } | null;
  if (!saved || saved.day !== dayOf(now) || !Array.isArray(saved.rounds)) return emptyRecord(now);
  return { day: saved.day, rounds: saved.rounds.map(readRound).filter((r) => r !== null) };
}

/** The bet item as recorded (its kind only when it has one) */
export function roundItem(item: BetItem): RoundItem {
  return item.kind ? { emoji: item.emoji, name: item.name, kind: item.kind } : { emoji: item.emoji, name: item.name };
}

/** `record` with one more round; a record of an earlier day is dropped first */
export function addRound(record: TodayRecord, round: TodayRound, now: number = round.at): TodayRecord {
  const base = record.day === dayOf(now) ? record : emptyRecord(now);
  return { day: base.day, rounds: [...base.rounds, round] };
}

/** Adds a round to the saved record and returns the new record */
export function saveRound(round: TodayRound, now: number = round.at): TodayRecord {
  const next = addRound(loadToday(now), round, now);
  writeJson(STORAGE_KEYS.today, next);
  return next;
}

/** Empties today's record */
export function clearToday(now: number = Date.now()): TodayRecord {
  const next = emptyRecord(now);
  writeJson(STORAGE_KEYS.today, next);
  return next;
}

const hasLoser = (r: TodayRound, memberId: string) => r.losers.some((l) => l.memberId === memberId);

/** Rounds each member got stuck with, in play order */
export function roundsByMember(record: TodayRecord): Map<string, TodayRound[]> {
  const by = new Map<string, TodayRound[]>();
  for (const r of record.rounds) {
    for (const { memberId } of r.losers) {
      const list = by.get(memberId);
      if (list) list.push(r);
      else by.set(memberId, [r]);
    }
  }
  return by;
}

/** How many of the last rounds in a row landed on this member (0 when the last one did not) */
function runOf(record: TodayRecord, memberId: string): number {
  let count = 0;
  for (let i = record.rounds.length - 1; i >= 0 && hasLoser(record.rounds[i], memberId); i--) count++;
  return count;
}

/** Streak worth showing for a member (🔥 N연속): in 2 or more of the last rounds in a row, else 0 */
export function streakOf(record: TodayRecord, memberId: string): number {
  const n = runOf(record, memberId);
  return n >= 2 ? n : 0;
}

/** Someone of the last round has a streak worth showing */
export function hasStreak(record: TodayRecord): boolean {
  return (record.rounds.at(-1)?.losers ?? []).some((l) => streakOf(record, l.memberId) > 0);
}

export interface RecordRow {
  memberId: string;
  /** Current name, or the recorded one of a deleted member */
  name: string;
  rounds: TodayRound[];
}

/**
 * Rows of the tally: members in roster order who play now or got stuck with something today, then members deleted
 * since who did (under their recorded name).
 */
export function recordRows(
  record: TodayRecord,
  members: readonly { id: string; name: string }[],
  playing: ReadonlySet<string>,
): RecordRow[] {
  const by = roundsByMember(record);
  const rows: RecordRow[] = members
    .filter((m) => playing.has(m.id) || by.has(m.id))
    .map((m) => ({ memberId: m.id, name: m.name, rounds: by.get(m.id) ?? [] }));
  const known = new Set(members.map((m) => m.id));
  for (const [memberId, rounds] of by) {
    const name = rounds.at(-1)!.losers.find((l) => l.memberId === memberId)!.name;
    if (!known.has(memberId)) rows.push({ memberId, name, rounds });
  }
  return rows;
}
