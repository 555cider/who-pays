import type { GameResult, Participant } from '../../types';

/**
 * Suspense rule shared by elimination games: the bet rank (targetRank) is decided LAST.
 *
 * An elimination game removes one player per round. Handing out ranks from the bottom (first out =
 * 꼴등) decides a 꼴등 bet in the first seconds and leaves the rest of the game meaningless.
 * Instead, ranks worse than the target go first (n, n-1 … t+1 — 탈락), then ranks better than the
 * target (1, 2 … t-1 — 통과/탈출), and the last player left takes the target rank.
 *
 *   n=5, t=5 (꼴등 bet): 1 2 3 4   → everyone escapes one by one, the one left is 꼴등
 *   n=5, t=1 (1등 bet):  5 4 3 2   → classic elimination, the survivor is 1등
 *   n=5, t=3:            5 4 1 2   → last one left is 3등
 */

/**
 * Ranks handed out to the 1st, 2nd … removed player. With several winners (`count`, the paying ranks targetRank …
 * targetRank+count-1) the ranks outside that band go the same way, and the `count` players left take the band
 * together: the order is n - count long.
 *
 *   n=6, t=5, count=2 (꼴등 2명): 1 2 3 4 → the two left are 5등·꼴등
 *   n=6, t=1, count=2 (1·2등):    6 5 4 3 → the two left are 1·2등
 */
export function suspenseRankOrder(n: number, targetRank: number, count = 1): number[] {
  const k = Math.max(1, Math.round(count));
  if (n <= k) return [];
  const t = Math.min(n - k + 1, Math.max(1, Math.round(targetRank)));
  const order: number[] = [];
  for (let r = n; r > t + k - 1; r--) order.push(r);
  for (let r = 1; r < t; r++) order.push(r);
  return order;
}

/** 'out' (탈락, worse than the paying band) or 'safe' (통과/탈출, better than it) */
export function exitKind(rank: number, targetRank: number, count = 1): 'out' | 'safe' {
  return rank > targetRank + Math.max(1, Math.round(count)) - 1 ? 'out' : 'safe';
}

/**
 * Ranked result rows from an engine's players: the ranked ones sorted 1..n, each with its time and the game's own
 * record text. Engines use it for `results()`.
 */
export function rankedResults<T extends { rank?: number; participant: Participant }>(
  players: readonly T[],
  time: (p: T) => number,
  label?: (p: T) => string | undefined,
): GameResult[] {
  return players
    .filter((p): p is T & { rank: number } => p.rank !== undefined)
    .sort((a, b) => a.rank - b.rank)
    .map((p) => ({ rank: p.rank, participant: p.participant, finishTime: time(p), recordLabel: label?.(p) }));
}
