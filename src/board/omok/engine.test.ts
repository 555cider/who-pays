import { describe, expect, it } from 'vitest';
import { seeded } from '../../utils/random';
import {
  at,
  Cell,
  CELLS,
  computerMove,
  hintMove,
  forbiddenReason,
  isOver,
  newGame,
  OmokState,
  place,
  randomMove,
  threatened,
  toMove,
  undo,
  winningPoints,
} from './engine';

/** Board from rows of `.` `X` (black) `O` (white); rows not given are empty, rows start at the top-left */
function board(rows: string[], top = 0, left = 0): Cell[] {
  const cells = new Array<Cell>(CELLS).fill(0);
  rows.forEach((line, r) =>
    [...line].forEach((ch, c) => {
      if (ch === 'X') cells[at(top + r, left + c)] = 1;
      if (ch === 'O') cells[at(top + r, left + c)] = 2;
    }),
  );
  return cells;
}

/** State with `next` to move: only the parity of `moves` decides whose turn it is */
function stateOf(cells: Cell[], next: 1 | 2): OmokState {
  const stones = cells.filter((v) => v !== 0).length;
  const moves = Array.from({ length: stones + ((stones % 2 === 0) === (next === 1) ? 0 : 1) }, () => -1);
  return { cells, moves, winner: null, draw: false };
}

/** Plays the moves from an empty board, alternating black and white */
function play(points: [number, number][]): OmokState {
  return points.reduce((s, [r, c]) => place(s, at(r, c)), newGame());
}

describe('win', () => {
  it.each([
    ['row', [0, 1]],
    ['column', [1, 0]],
    ['diagonal', [1, 1]],
    ['anti-diagonal', [1, -1]],
  ] as const)('five in a %s wins', (_, [dr, dc]) => {
    const moves: [number, number][] = [];
    for (let k = 0; k < 5; k++) {
      moves.push([7 + dr * k, 5 + dc * k]);
      if (k < 4) moves.push([0, k * 2]);
    }
    const s = play(moves);
    expect(s.winner?.stone).toBe(1);
    expect(s.winner?.line).toHaveLength(5);
    expect(isOver(s)).toBe(true);
    expect(() => place(s, at(14, 14))).toThrow();
  });

  it('six in a row also wins', () => {
    // Black X X X _ X X on row 7, white elsewhere; black fills the gap
    const s = play([
      [7, 0],
      [0, 0],
      [7, 1],
      [0, 2],
      [7, 2],
      [0, 4],
      [7, 4],
      [0, 6],
      [7, 5],
      [0, 8],
      [7, 3],
    ]);
    expect(s.winner?.stone).toBe(1);
    expect(s.winner?.line).toHaveLength(6);
  });

  it('four is not a win', () => {
    const s = play([
      [7, 0],
      [0, 0],
      [7, 1],
      [0, 2],
      [7, 2],
      [0, 4],
      [7, 3],
    ]);
    expect(s.winner).toBeNull();
    expect(toMove(s)).toBe(2);
  });
});

describe('double-three', () => {
  it('two solid open threes are forbidden', () => {
    // . X X . on row 7 and column 7 meeting at (7,7)
    const cells = board(['', '', '', '', '', '.......X', '.......X', '.....XX.'], 0, 0);
    expect(forbiddenReason(cells, at(7, 7), 1)).toBe('double-three');
    // White is not affected by black's shape
    expect(forbiddenReason(cells, at(7, 7), 2)).toBeNull();
  });

  it('a gapped three counts as open', () => {
    // Row: X . X with the move at the right → X . X X ; column: two above
    const cells = board(['', '', '', '', '', '.......X', '.......X', '....X.X.']);
    expect(forbiddenReason(cells, at(7, 7), 1)).toBe('double-three');
  });

  it('applies to white too', () => {
    const cells = board(['', '', '', '', '', '.......O', '.......O', '.....OO.']);
    expect(forbiddenReason(cells, at(7, 7), 2)).toBe('double-three');
  });

  it('a three blocked on one side is not open', () => {
    // Row: O X X + move → O X X X . : blocked by white on the left
    const cells = board(['', '', '', '', '', '.......X', '.......X', '....OXX.']);
    expect(forbiddenReason(cells, at(7, 7), 1)).toBeNull();
  });

  it('a three against the wall is not open', () => {
    const cells = board(['', '', '', '', '', '..X', '..X', 'XX.']);
    // Row 7: X X + move at col 2 → X X X at the left wall (only one open end)
    expect(forbiddenReason(cells, at(7, 2), 1)).toBeNull();
  });

  it('a three with no room for a straight four is not open', () => {
    // Row: O . X X + move . O → O . X X X . O: every four it can make touches a white stone
    const cells = board(['', '', '', '', '', '.......X', '.......X', '...O.XX.O']);
    expect(forbiddenReason(cells, at(7, 7), 1)).toBeNull();
  });

  it('a double-three that also makes five is allowed', () => {
    // Column 7 has X X X X above with the move completing five; row and diagonal threes as well
    const cells = board(['', '', '', '.......X', '.......X', '.......X', '.......X', '.....XX.', '......X', '.....X']);
    expect(forbiddenReason(cells, at(7, 7), 1)).toBeNull();
    expect(place(stateOf(cells, 1), at(7, 7)).winner?.stone).toBe(1);
  });

  it('four plus three is allowed', () => {
    // Row: X X X + move = four (one end blocked); column: open three
    const cells = board(['', '', '', '', '', '.......X', '.......X', '...OXXX.']);
    expect(forbiddenReason(cells, at(7, 7), 1)).toBeNull();
  });

  it('place refuses a forbidden point', () => {
    const cells = board(['', '', '', '', '', '.......X', '.......X', '.....XX.']);
    expect(() => place(stateOf(cells, 1), at(7, 7))).toThrow(/double-three/);
  });
});

describe('threat', () => {
  it('a four of the side that just moved is a threat to the side to move', () => {
    const cells = board(['', '', '', '', '', '', '', '...XXXX', '', 'OOO']);
    const s = stateOf(cells, 2);
    expect(threatened(s)).toBe(true);
    expect(winningPoints(cells, 1).sort((a, b) => a - b)).toEqual([at(7, 2), at(7, 7)]);
  });

  it('an open three is not a threat yet', () => {
    const cells = board(['', '', '', '', '', '', '', '...XXX', '', 'OO']);
    expect(threatened(stateOf(cells, 2))).toBe(false);
  });
});

const LEVELS = [1, 2, 3] as const;

/** Black's victory by fours from here: (9,7) makes a four (blocked at (10,7)), then (10,6) a straight four */
const VCF_PUZZLE = board([
  'O.............O',
  '',
  '',
  '',
  '',
  '.......O',
  '.......X',
  '.......X.X',
  '.......XX',
  '',
  '',
  '',
  '',
  '',
  'O',
]);

describe('computer', () => {
  it.each(LEVELS)('level %i takes its own five', (level) => {
    // White to move with O O O O . and black threatening too: winning beats blocking
    const cells = board(['', '', '', '', '', '', '', '.OOOO', '', '.XXXX']);
    const s = stateOf(cells, 2);
    for (let seed = 0; seed < 5; seed++) expect(place(s, computerMove(s, seeded(seed), level)).winner?.stone).toBe(2);
  });

  it.each(LEVELS)("level %i blocks the opponent's five", (level) => {
    const cells = board(['', '', '', '', '', '', '', 'OXXXX', '', '..OO.O']);
    const s = stateOf(cells, 2);
    for (let seed = 0; seed < 5; seed++) expect(computerMove(s, seeded(seed), level)).toBe(at(7, 5));
  });

  it.each([2, 3])('level %i blocks an open three', (level) => {
    const cells = board(['', '', '', '', '', '', '', '....XXX', '', '.O']);
    const s = stateOf(cells, 2);
    for (let seed = 0; seed < 5; seed++) {
      expect([at(7, 3), at(7, 7)]).toContain(computerMove(s, seeded(seed), level));
    }
  });

  it('hard blocks a gapped three', () => {
    // X X . X on row 7: the gap or either end
    const cells = board(['', '', '', '', '', '', '', '....XX.X', '', '.O']);
    const s = stateOf(cells, 2);
    for (let seed = 0; seed < 5; seed++) {
      expect([at(7, 3), at(7, 6), at(7, 8)]).toContain(computerMove(s, seeded(seed), 3));
    }
  });

  it('easy misses an open three some of the time', () => {
    const cells = board(['', '', '', '', '', '', '', '....XXX', '', '.O']);
    const s = stateOf(cells, 2);
    let blocked = 0;
    for (let seed = 0; seed < 40; seed++)
      if ([at(7, 3), at(7, 7)].includes(computerMove(s, seeded(seed), 1))) blocked++;
    expect(blocked).toBeGreaterThan(10);
    expect(blocked).toBeLessThan(40);
  });

  it.each(LEVELS)('level %i never plays a forbidden point', (level) => {
    // (7,7) would make two open threes for black, the best shape on the board, but it is forbidden
    const cells = board(['O.............O', '', '', '', '', '.......X', '.......X', '.....XX.']);
    cells[at(14, 0)] = 2;
    cells[at(14, 14)] = 2;
    const s = stateOf(cells, 1);
    for (let seed = 0; seed < 10; seed++) expect(computerMove(s, seeded(seed), level)).not.toBe(at(7, 7));
    expect(hintMove(s)).not.toBe(at(7, 7));
  });

  it('hard wins a victory by fours', () => {
    let s = stateOf(VCF_PUZZLE.slice(), 1);
    // No five and no straight four to start with: only the sequence of fours wins
    expect(winningPoints(s.cells, 1)).toEqual([]);
    expect(hintMove(s)).toBe(at(9, 7));
    for (let ply = 0; ply < 6 && !isOver(s); ply++) s = place(s, computerMove(s, seeded(ply), toMove(s) === 1 ? 3 : 2));
    expect(s.winner?.stone).toBe(1);
  });

  it("hard stops the opponent's victory by fours", () => {
    // Same stones, white to move: after its answer black (hard too) finds no win within a few moves
    let s = stateOf(VCF_PUZZLE.slice(), 2);
    for (let ply = 0; ply < 8 && !isOver(s); ply++) s = place(s, computerMove(s, seeded(ply), 3));
    expect(s.winner?.stone).not.toBe(1);
  });

  it('the victory by fours is real: a far-away white move loses', () => {
    let s = place(stateOf(VCF_PUZZLE.slice(), 2), at(0, 7));
    for (let ply = 0; ply < 6 && !isOver(s); ply++) s = place(s, computerMove(s, seeded(ply), toMove(s) === 1 ? 3 : 2));
    expect(s.winner?.stone).toBe(1);
  });
});

describe('levels against each other', () => {
  /** Wins of level `a` over `b` in `games` games, colors alternating, seeded */
  function match(a: number, b: number, games: number): { wins: number; maxMs: number } {
    const rng = seeded(1);
    let wins = 0;
    let maxMs = 0;
    for (let g = 0; g < games; g++) {
      const aStone = g % 2 === 0 ? 1 : 2;
      let s = newGame();
      while (!isOver(s)) {
        const t0 = performance.now();
        const move = computerMove(s, rng, toMove(s) === aStone ? a : b);
        maxMs = Math.max(maxMs, performance.now() - t0);
        s = place(s, move);
      }
      if (s.winner?.stone === aStone) wins++;
    }
    return { wins, maxMs };
  }

  it('hard beats normal in most of 40 games, each move well under 200 ms', () => {
    const { wins, maxMs } = match(3, 2, 40);
    expect(wins).toBeGreaterThanOrEqual(30);
    expect(maxMs).toBeLessThan(200);
  });

  it('easy loses to normal most of the time', () => {
    expect(match(1, 2, 20).wins).toBeLessThan(8);
  });
});

describe('undo', () => {
  it('takes back moves one at a time, back to the start', () => {
    const states = [newGame()];
    const rng = seeded(3);
    for (let k = 0; k < 12; k++) states.push(place(states[k], computerMove(states[k], rng)));
    for (let k = 12; k > 0; k--) expect(undo(states[k])).toEqual(states[k - 1]);
    expect(undo(newGame())).toEqual(newGame());
  });

  it('reopens a won game', () => {
    const before = play([
      [7, 0],
      [0, 0],
      [7, 1],
      [0, 2],
      [7, 2],
      [0, 4],
      [7, 3],
      [0, 6],
    ]);
    const won = place(before, at(7, 4));
    expect(won.winner?.stone).toBe(1);
    const back = undo(won);
    expect(back).toEqual(before);
    expect(isOver(back)).toBe(false);
    expect(place(back, at(7, 4))).toEqual(won);
  });

  it('reopens a drawn game', () => {
    const cells = new Array<Cell>(CELLS).fill(0);
    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) cells[at(r, c)] = Math.floor((c + (r % 2) * 2 + Math.floor(r / 2)) / 2) % 2 ? 2 : 1;
    }
    const last = cells.indexOf(1);
    cells[last] = 0;
    const before = stateOf(cells, 1);
    const drawn = place(before, last);
    expect(drawn.draw).toBe(true);
    const back = undo(drawn);
    expect(back.draw).toBe(false);
    expect(back.cells).toEqual(before.cells);
  });
});

describe('whole games', () => {
  it('a full board without five is a draw', () => {
    // Stripes that never line up five in any direction: 113 black, 112 white
    const cells = new Array<Cell>(CELLS).fill(0);
    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) cells[at(r, c)] = Math.floor((c + (r % 2) * 2 + Math.floor(r / 2)) / 2) % 2 ? 2 : 1;
    }
    const last = cells.indexOf(1);
    cells[last] = 0;
    const s = place(stateOf(cells, 1), last);
    expect(s.winner).toBeNull();
    expect(s.draw).toBe(true);
    expect(isOver(s)).toBe(true);
  });

  it.each([1, 2, 3, 4, 5])('seeded computer vs random game %i ends', (seed) => {
    const rng = seeded(seed);
    let s = newGame();
    while (!isOver(s)) {
      const move = toMove(s) === 1 ? computerMove(s, rng) : randomMove(s, rng);
      s = place(s, move);
    }
    expect(s.winner?.stone).toBe(1);
  });

  it('two computers finish a game', () => {
    const rng = seeded(42);
    let s = newGame();
    while (!isOver(s)) s = place(s, computerMove(s, rng));
    expect(s.moves.length).toBeLessThanOrEqual(CELLS);
    expect(s.winner !== null || s.draw).toBe(true);
  });
});
