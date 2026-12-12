import type { Participant } from '../../types';
import type { BoardResult, Team } from '../types';
import { FourState, lineLabel } from './engine';

/** What the screen knows about each move beyond the board: who played it and how long they took */
export interface MoveMeta {
  /** Missing = the computer */
  player?: Participant;
  thinkMs: number;
}

/** A 훈수 a team took: shown before move number `at` (0-based index into `moves`), pointing at `col` */
export interface HintUse {
  side: 0 | 1;
  at: number;
  col: number;
}

const nameOf = (p?: Participant) => p?.name ?? '컴퓨터';

/** The player who did `count` the most (first to reach it on a tie), or null when nobody did */
function top(entries: { player?: Participant; n: number }[]): { player?: Participant; n: number } | null {
  const byKey = new Map<string, { player?: Participant; n: number }>();
  for (const e of entries) {
    const key = e.player?.id ?? '';
    const cur = byKey.get(key) ?? { player: e.player, n: 0 };
    cur.n += e.n;
    byKey.set(key, cur);
  }
  let best: { player?: Participant; n: number } | null = null;
  for (const v of byKey.values()) if (v.n > 0 && (!best || v.n > best.n)) best = v;
  return best;
}

/**
 * Final ranking and highlight lines of a finished game: 결정타 (the winning stone), 위기 막기 (most blocks),
 * 훈수 (each team that took one; also when it played there and won), 시간 초과 (most timeouts), 장고 (longest
 * average think among members, two moves or more).
 */
export function fourResult(
  teams: readonly Team[],
  s: FourState,
  meta: readonly MoveMeta[],
  hints: readonly HintUse[] = [],
): BoardResult {
  const stones = (side: number) => s.moves.filter((m) => m.side === side).length;
  const standings =
    s.winner !== null && s.line
      ? [
          { rank: 1, team: teams[s.winner], record: lineLabel(s.line) },
          { rank: 2, team: teams[1 - s.winner], record: `돌 ${stones(1 - s.winner)}개` },
        ]
      : // Both teams hold 21 stones on a full board: 선공·후공 tells the rows apart
        teams.map((team) => ({
          rank: 1,
          team,
          record: `무승부 · ${s.moves[0]?.side === team.index ? '선공' : '후공'} · 돌 ${stones(team.index)}개`,
        }));

  const highlights: string[] = [];
  if (s.winner !== null) highlights.push(`결정타 · ${nameOf(meta[s.moves.length - 1]?.player)} ${s.moves.length}수째`);
  const blocks = top(s.moves.map((m, i) => ({ player: meta[i]?.player, n: m.blocked ? 1 : 0 })));
  if (blocks) highlights.push(`위기 막기 · ${nameOf(blocks.player)} ${blocks.n}번`);
  for (const h of hints) {
    const played = s.moves[h.at];
    const followed = played?.side === h.side && played.col === h.col;
    const won = followed && s.winner === h.side;
    const tail = !won ? '' : h.at === s.moves.length - 1 ? ' · 그 자리로 4목 완성' : ' · 그 자리에 두고 승리';
    highlights.push(`훈수 · ${teams[h.side].name}${tail}`);
  }
  const timeouts = top(s.moves.map((m, i) => ({ player: meta[i]?.player, n: m.timeout ? 1 : 0 })));
  if (timeouts) highlights.push(`시간 초과 · ${nameOf(timeouts.player)} ${timeouts.n}번`);

  const thinks = new Map<string, { player: Participant; total: number; count: number }>();
  s.moves.forEach((m, i) => {
    const p = meta[i]?.player;
    if (!p || m.timeout) return;
    const t = thinks.get(p.id) ?? { player: p, total: 0, count: 0 };
    t.total += meta[i].thinkMs;
    t.count++;
    thinks.set(p.id, t);
  });
  let slow: { player: Participant; avg: number } | null = null;
  for (const t of thinks.values()) {
    const avg = t.total / t.count;
    if (t.count >= 2 && (!slow || avg > slow.avg)) slow = { player: t.player, avg };
  }
  if (slow) highlights.push(`장고 · ${slow.player.name} 평균 ${(slow.avg / 1000).toFixed(1)}초`);

  return { standings, highlights };
}
