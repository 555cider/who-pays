/**
 * Resolve the bet target rank for the given player count.
 * 'last' always follows the player count; numeric ranks are clamped to it. Pure, so engines can use it.
 */
export function resolveTargetRank(targetRank: number | 'last', playerCount: number): number {
  const count = Math.max(1, playerCount);
  if (targetRank === 'last') return count;
  return Math.min(Math.max(1, targetRank), count);
}
