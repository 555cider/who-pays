import { describe, expect, it } from 'vitest';
import { seeded } from '../../utils/random';
import {
  COLS,
  ROWS,
  canDrop,
  computerMove,
  drop,
  FourState,
  hintMove,
  isOver,
  Level,
  lineLabel,
  newGame,
  randomColumn,
  Side,
  undo,
  winningColumns,
} from './engine';

/** Plays columns in order from a fresh game (side 0 first) */
function play(cols: number[], first: 0 | 1 = 0): FourState {
  return cols.reduce((s, c) => drop(s, c), newGame(first));
}

describe('4목 engine', () => {
  it('drops a stone onto the lowest empty cell and alternates sides', () => {
    const s = play([3, 3]);
    expect(s.cols[3]).toEqual([0, 1]);
    expect(s.moves.map((m) => m.row)).toEqual([0, 1]);
    expect(s.turn).toBe(0);
  });

  it('wins across', () => {
    const s = play([0, 0, 1, 1, 2, 2, 3]);
    expect(s.winner).toBe(0);
    expect(s.line).toEqual([
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ]);
    expect(lineLabel(s.line!)).toBe('가로 4목');
    expect(isOver(s)).toBe(true);
  });

  it('wins up', () => {
    const s = play([2, 3, 2, 3, 2, 3, 2]);
    expect(s.winner).toBe(0);
    expect(lineLabel(s.line!)).toBe('세로 4목');
  });

  it('wins on the rising diagonal', () => {
    // side 0 on (0,0) (1,1) (2,2) (3,3)
    const s = play([0, 1, 1, 2, 2, 3, 2, 3, 3, 5, 3]);
    expect(s.winner).toBe(0);
    expect(s.line).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
    expect(lineLabel(s.line!)).toBe('대각선 4목');
  });

  it('wins on the falling diagonal, whichever end lands last', () => {
    // side 0 on (3,0) (2,1) (1,2) (0,3); the last stone is the top-left one
    const s = play([3, 2, 2, 1, 1, 0, 1, 0, 0, 5, 0]);
    expect(s.winner).toBe(0);
    expect(lineLabel(s.line!)).toBe('대각선 4목');
    expect(s.line).toHaveLength(4);
    expect(s.line).toContainEqual([0, 3]);
    expect(s.line).toContainEqual([3, 0]);
  });

  it('counts a run longer than four', () => {
    const s = play([0, 0, 1, 1, 3, 3, 4, 4, 2]);
    expect(s.winner).toBe(0);
    expect(lineLabel(s.line!)).toBe('가로 5목');
  });

  it('refuses a full column, an off-board column and any move after the end', () => {
    const s = play([0, 0, 0, 0, 0, 0]);
    expect(canDrop(s, 0)).toBe(false);
    expect(() => drop(s, 0)).toThrow();
    expect(() => drop(s, COLS)).toThrow();
    expect(() => drop(s, -1)).toThrow();
    const won = play([2, 3, 2, 3, 2, 3, 2]);
    expect(canDrop(won, 0)).toBe(false);
    expect(() => drop(won, 0)).toThrow();
  });

  it('ends in a draw on a full board with no four', () => {
    // Column pairs filled in the pattern that never lines up four: 0,1 / 2,3 / 4,5 then 6
    const order: number[] = [];
    for (const [a, b] of [
      [0, 1],
      [2, 3],
      [4, 5],
    ]) {
      for (let i = 0; i < 3; i++) order.push(a, b);
      for (let i = 0; i < 3; i++) order.push(b, a);
    }
    for (let i = 0; i < ROWS; i++) order.push(6);
    const s = play(order);
    expect(s.winner).toBeNull();
    expect(s.draw).toBe(true);
    expect(s.cols.every((c) => c.length === ROWS)).toBe(true);
    expect(isOver(s)).toBe(true);
  });

  it('finds the columns where a side wins next', () => {
    // side 0 has three across on the bottom (0..2); side 1 has stones above them
    const s = play([0, 0, 1, 1, 2, 2]);
    expect(winningColumns(s, 0)).toEqual([3]);
    // side 1's three on row 1 needs the cell above (3,0), not playable yet
    expect(winningColumns(s, 1)).toEqual([]);
    // once (3,0) is filled the cell above becomes playable and counts
    expect(winningColumns(drop(drop(s, 5), 3), 1)).toEqual([3]);
  });

  it('marks a move that blocks the other side', () => {
    const s = play([0, 6, 1, 6, 2, 3]);
    expect(s.moves[5].blocked).toBe(true);
    expect(s.moves[4].blocked).toBe(false);
  });

  it('records a move played on timeout', () => {
    const s = drop(newGame(), 4, { timeout: true });
    expect(s.moves[0].timeout).toBe(true);
  });

  const LEVELS: Level[] = [1, 2, 3];

  it('computer takes a win at every level', () => {
    // side 0 to move with three up in column 2
    const s = play([2, 3, 2, 3, 2, 4]);
    expect(s.turn).toBe(0);
    for (const level of LEVELS)
      for (let seed = 0; seed < 10; seed++) expect(computerMove(s, seeded(seed), level)).toBe(2);
  });

  it('computer blocks the other side at every level', () => {
    // side 1 to move; side 0 threatens column 3 on the bottom row
    const s = play([0, 6, 1, 6, 2]);
    expect(s.turn).toBe(1);
    for (const level of LEVELS)
      for (let seed = 0; seed < 10; seed++) expect(computerMove(s, seeded(seed), level)).toBe(3);
  });

  it('computer prefers winning over blocking at every level', () => {
    // both sides threaten; side 0 to move wins in column 3 rather than blocking column 4
    const s = play([0, 4, 1, 4, 2, 4]);
    expect(winningColumns(s, 1)).toEqual([4]);
    for (const level of LEVELS) expect(computerMove(s, seeded(1), level)).toBe(3);
  });

  it('보통 and 어려움 stop an open two on the bottom row from becoming _XXX_', () => {
    // side 0 holds (2,0)(3,0), side 1 is to move: 1 or 4 would leave side 0 two wins at once
    const left = play([3, 3, 2]);
    const right = play([3, 3, 4]);
    // 어려움 ignores the random source, so one seed covers it
    for (const level of [2, 3] as Level[])
      for (let seed = 0; seed < (level === 3 ? 1 : 20); seed++) {
        expect([1, 4]).toContain(computerMove(left, seeded(seed), level));
        expect([2, 5]).toContain(computerMove(right, seeded(seed), level));
      }
  });

  it('보통 never falls to the bottom-row _XXX_ plan', () => {
    // The human opens in the middle and builds _XXX_ on the bottom row whenever one drop makes two wins
    const rng = seeded(99);
    const human = (s: FourState): number => {
      const win = winningColumns(s, 0);
      if (win.length) return win[0];
      for (const c of [2, 4, 1, 5, 3])
        if (!s.cols[c].length && winningColumns({ ...drop(s, c), turn: 0 }, 0).length >= 2) return c;
      for (const c of [3, 2, 4]) if (!s.cols[c].length) return c;
      return randomColumn(s, rng);
    };
    for (let game = 0; game < 300; game++) {
      let s = newGame(0);
      for (let ply = 0; ply < 8 && !isOver(s); ply++) s = drop(s, s.turn === 0 ? human(s) : computerMove(s, rng, 2));
      expect(s.winner).not.toBe(0);
      if (!isOver(s) && s.turn === 1) expect(winningColumns(s, 0).length).toBeLessThan(2);
    }
  });

  it('어려움 beats 보통 with either side first', () => {
    const rng = seeded(3);
    let hardWins = 0;
    const games = 8;
    for (let game = 0; game < games; game++) {
      const hard = (game % 2) as Side;
      let s = newGame(0);
      while (!isOver(s)) s = drop(s, computerMove(s, rng, s.turn === hard ? 3 : 2));
      if (s.winner === hard) hardWins++;
    }
    expect(hardWins).toBeGreaterThanOrEqual(games - 1);
  });

  it('어려움 keeps each move within its node budget', () => {
    // A loose wall-clock bound: a spent node budget costs about 45 ms on a desktop CPU
    let s = play([3, 3, 2, 4]);
    let slowest = 0;
    while (!isOver(s)) {
      const t0 = performance.now();
      const c = computerMove(s, seeded(0), 3);
      slowest = Math.max(slowest, performance.now() - t0);
      s = drop(s, c);
    }
    expect(slowest).toBeLessThan(1000);
  });

  it('hint plays the 어려움 move for the side to move', () => {
    // side 0 to move with (2,0)(3,0): 1 or 4 makes two wins at once
    const s = play([3, 6, 2, 6]);
    expect([1, 4]).toContain(hintMove(s));
    expect(hintMove(s)).toBe(computerMove(s, seeded(0), 3));
    // the side to move gets the hint: side 1 here must stop the same threat
    const t = play([3, 3, 2]);
    expect([1, 4]).toContain(hintMove(t));
    expect(() => hintMove(play([2, 3, 2, 3, 2, 3, 2]))).toThrow();
  });

  it('undo takes moves back one by one to the start', () => {
    const rng = seeded(11);
    const states = [newGame(1)];
    while (!isOver(states[states.length - 1])) {
      const s = states[states.length - 1];
      states.push(drop(s, computerMove(s, rng, 1)));
    }
    let s = states[states.length - 1];
    for (let i = states.length - 2; i >= 0; i--) {
      s = undo(s);
      expect(s).toEqual(states[i]);
    }
    expect(undo(s)).toBe(s);
  });

  it('undo reopens a won game for the side that won', () => {
    const won = play([2, 3, 2, 3, 2, 3, 2]);
    const back = undo(won);
    expect(back.winner).toBeNull();
    expect(back.line).toBeNull();
    expect(back.turn).toBe(0);
    expect(canDrop(back, 2)).toBe(true);
  });

  it('random column only picks open columns', () => {
    const s = play([0, 0, 0, 0, 0, 0]);
    for (let seed = 0; seed < 50; seed++) expect(randomColumn(s, seeded(seed))).not.toBe(0);
  });

  it('seeded games between a computer and random play always end', () => {
    for (let seed = 0; seed < 200; seed++) {
      const rng = seeded(seed);
      let s = newGame((seed % 2) as 0 | 1);
      let guard = 0;
      while (!isOver(s)) {
        s = drop(s, s.turn === 0 ? computerMove(s, rng) : randomColumn(s, rng));
        expect(++guard).toBeLessThanOrEqual(COLS * ROWS);
      }
      expect(s.winner !== null || s.draw).toBe(true);
      if (s.winner !== null) expect(s.line!.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('computer against computer is reproducible from a seed', () => {
    const run = (seed: number) => {
      const rng = seeded(seed);
      let s = newGame();
      while (!isOver(s)) s = drop(s, computerMove(s, rng));
      return s.moves.map((m) => m.col).join('');
    };
    expect(run(7)).toBe(run(7));
  });
});
