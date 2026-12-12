import { describe, expect, it } from 'vitest';
import type { Participant } from '../../types';
import { makeTeam } from '../teams';
import { drop, newGame } from './engine';
import { fourResult, MoveMeta } from './result';

const member = (id: string): Participant => ({ id, name: id, character: 'mandu', color: 'red', selected: true });

describe('4목 result', () => {
  const a = member('민지');
  const b = member('현우');
  const teams = [makeTeam(0, [a]), makeTeam(1, [b])];

  it('ranks the winner with its line and lists the highlights', () => {
    // 민지 lines up the bottom row; 현우 blocks once (column 3 after 0,1,2) then 민지 wins on the other side
    let s = newGame(0);
    const meta: MoveMeta[] = [];
    const cols = [1, 1, 2, 2, 3, 0, 4];
    cols.forEach((c, i) => {
      s = drop(s, c, { timeout: i === 1 });
      meta.push({ player: i % 2 ? b : a, thinkMs: i % 2 ? 9000 : 2000 });
    });
    expect(s.winner).toBe(0);
    const r = fourResult(teams, s, meta);
    expect(r.standings.map((x) => [x.rank, x.team.name, x.record])).toEqual([
      [1, '빨강팀', '가로 4목'],
      [2, '파랑팀', '돌 3개'],
    ]);
    expect(r.highlights).toEqual([
      '결정타 · 민지 7수째',
      '위기 막기 · 현우 1번',
      '시간 초과 · 현우 1번',
      '장고 · 현우 평균 9.0초',
    ]);
  });

  it('lists each 훈수, and says so when the team played there and won', () => {
    let s = newGame(0);
    for (const c of [0, 6, 1, 6, 2, 5, 3]) s = drop(s, c);
    expect(s.winner).toBe(0);
    const hints = [
      { side: 1 as const, at: 1, col: 3 },
      { side: 0 as const, at: 6, col: 3 },
    ];
    expect(fourResult(teams, s, [], hints).highlights).toEqual([
      '결정타 · 컴퓨터 7수째',
      '훈수 · 파랑팀',
      '훈수 · 빨강팀 · 그 자리로 4목 완성',
    ]);
    // Followed early, won later with another stone
    expect(fourResult(teams, s, [], [{ side: 0, at: 0, col: 0 }]).highlights).toContain(
      '훈수 · 빨강팀 · 그 자리에 두고 승리',
    );
    // Played elsewhere: only that the team took one
    expect(fourResult(teams, s, [], [{ side: 0, at: 4, col: 3 }]).highlights).toContain('훈수 · 빨강팀');
  });

  it('gives both teams first place on a draw, each with its own record', () => {
    // A full board: 42 stones, 파랑팀 (seat 1) moved first; only who moved matters for the ranking
    const moves = Array.from({ length: 42 }, (_, i) => ({
      col: i % 7,
      row: Math.floor(i / 7),
      side: (i % 2 ? 0 : 1) as 0 | 1,
      timeout: false,
      blocked: false,
    }));
    const r = fourResult(teams, { ...newGame(1), moves, draw: true }, []);
    expect(r.standings.map((x) => x.rank)).toEqual([1, 1]);
    expect(r.standings.map((x) => x.record)).toEqual(['무승부 · 후공 · 돌 21개', '무승부 · 선공 · 돌 21개']);
  });
});
