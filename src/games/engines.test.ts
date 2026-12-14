/**
 * Contract every game engine keeps (README 「엔진 규칙」): it ends on its own, ranks every player exactly once
 * (1..n), replays the same game from the same seed, and gives everyone a fair chance at the paying rank.
 * A new engine joins by adding one entry to ENGINES.
 */
import { describe, expect, it } from 'vitest';
import type { GameResult, Participant } from '../types';
import { Rng, seeded } from '../utils/random';
import { LiveRaceSimulation } from './race/engine';
import { MarbleSimulation } from './marble/engine';
import { BombGame } from './bomb/engine';
import { createLadderGame, LadderShow } from './ladder/engine';
import { SumoGame } from './sumo/engine';
import { WheelGame } from './wheel/engine';
import { YutGame, yutDecidingArrival } from './yut/engine';
import { RpsGame } from './rps/engine';
import { CupsGame } from './cups/engine';
import { suspenseRankOrder } from './shared/suspense';

/** A running engine, seen from the outside: advance it and read the ranking once it is over */
interface Run {
  step(dt: number): void;
  done(): boolean;
  results(): GameResult[];
}

type Factory = (players: Participant[], targetRank: number, rng: Rng) => Run;

const ENGINES: Record<string, Factory> = {
  race: (ps, _t, rng) => {
    const g = new LiveRaceSimulation(ps, rng);
    return { step: (dt) => void g.update(dt), done: () => g.isFinished, results: () => g.getFinalResults() };
  },
  marble: (ps, _t, rng) => {
    const g = new MarbleSimulation(ps, rng);
    return { step: (dt) => void g.update(dt), done: () => g.isFinished, results: () => g.results() };
  },
  bomb: (ps, t, rng) => fromGame(new BombGame(ps, t, rng)),
  ladder: (ps, t, rng) => fromGame(new LadderShow(createLadderGame(ps, t, rng))),
  sumo: (ps, t, rng) => fromGame(new SumoGame(ps, t, rng)),
  wheel: (ps, t, rng) => fromGame(new WheelGame(ps, t, rng)),
  yut: (ps, _t, rng) => fromGame(new YutGame(ps, rng)),
  rps: (ps, t, rng) => fromGame(new RpsGame(ps, t, rng)),
  // Nobody taps: every turn runs out and the engine picks for the player, as on a screen left alone
  cups: (ps, t, rng) => fromGame(new CupsGame(ps, t, rng)),
};

function fromGame(g: { update(dt: number): unknown; isFinished: boolean; results(): GameResult[] }): Run {
  return { step: (dt) => void g.update(dt), done: () => g.isFinished, results: () => g.results() };
}

function players(n: number): Participant[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    character: 'mandu',
    color: 'red',
    selected: true,
  }));
}

const DT = 1 / 60;
/** Longest game allowed, in game seconds (yut with 12 players is the slowest) */
const MAX_SECONDS = 1200;

function play(make: Factory, n: number, target: number, seed: number): GameResult[] {
  const run = make(players(n), target, seeded(seed));
  for (let i = 0; i < MAX_SECONDS / DT && !run.done(); i++) run.step(DT);
  expect(run.done(), `n=${n} t=${target} seed=${seed} did not finish`).toBe(true);
  return run.results();
}

describe.each(Object.entries(ENGINES))('%s engine', (_name, make) => {
  it('ranks every player exactly once, for every size and paying rank', () => {
    for (let n = 1; n <= 12; n++) {
      for (const target of new Set([1, Math.ceil(n / 2), n])) {
        const results = play(make, n, target, n * 100 + target);
        expect(results.map((r) => r.rank).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
        expect(new Set(results.map((r) => r.participant.id)).size).toBe(n);
      }
    }
  });

  it('replays the same game from the same seed', () => {
    const order = (seed: number) => play(make, 7, 7, seed).map((r) => `${r.rank}:${r.participant.id}`);
    expect(order(42)).toEqual(order(42));
  });

  it('gives each player a fair chance at the paying rank', () => {
    const n = 4;
    const games = 400;
    const paid = new Map<string, number>();
    for (let s = 0; s < games; s++) {
      const payer = play(make, n, n, 10_000 + s).find((r) => r.rank === n)!.participant.id;
      paid.set(payer, (paid.get(payer) ?? 0) + 1);
    }
    // 1/4 each; ±10 points leaves room for chance (about 4 standard deviations at 400 games)
    for (const p of players(n)) expect((paid.get(p.id) ?? 0) / games, `${p.id} paid share`).toBeGreaterThan(0.15);
    for (const p of players(n)) expect((paid.get(p.id) ?? 0) / games, `${p.id} paid share`).toBeLessThan(0.35);
  });
});

describe('several winners (당첨 인원 2~3)', () => {
  it('ladder: one bet card per paying rank, each landed on by its payer', () => {
    for (let n = 3; n <= 9; n++) {
      for (const [t, k] of [
        [1, 2],
        [n - 1, 2],
        [1, 3],
        [n - 2, 3],
      ]) {
        if (k > n - 1) continue;
        const game = createLadderGame(players(n), t, seeded(n * 10 + k), k);
        expect(game.betSlots.map((c) => game.cards[c])).toEqual(Array.from({ length: k }, (_, i) => t + i));
        expect(game.payers.map((s) => game.cards[game.lanes[s].end])).toEqual(game.betSlots.map((c) => game.cards[c]));
        const show = new LadderShow(game);
        while (!show.isFinished) show.update(DT);
        const paying = show.results().filter((r) => r.rank >= t && r.rank < t + k);
        expect(paying.map((r) => r.participant.id)).toEqual(game.payers.map((s) => game.lanes[s].participant.id));
      }
    }
  });

  it('yut: the deciding arrival comes no later than the race end (all but k arrived)', () => {
    expect(yutDecidingArrival(6, 1, 2)).toBe(2);
    expect(yutDecidingArrival(6, 5, 2)).toBe(4);
    expect(yutDecidingArrival(6, 6, 1)).toBe(5);
    expect(yutDecidingArrival(6, 3, 1)).toBe(3);
    // 3 players, 1·2등: the race ends at the 1st arrival, which settles both
    expect(yutDecidingArrival(3, 1, 2)).toBe(1);
    expect(yutDecidingArrival(4, 1, 3)).toBe(1);
    expect(yutDecidingArrival(1, 1, 1)).toBe(0);
    for (let seed = 1; seed <= 20; seed++) {
      const g = new YutGame(players(3), seeded(seed), 2);
      for (let i = 0; i < MAX_SECONDS / DT && !g.isFinished; i++) g.update(DT);
      if (g.timedOut) continue;
      expect(g.order.some((p) => p.arriveNo === yutDecidingArrival(3, 1, 2))).toBe(true);
      expect(g.results().filter((r) => r.rank <= 2)).toHaveLength(2);
    }
  });

  it('yut: ends once all but k have arrived; the k left take the last ranks', () => {
    for (let n = 3; n <= 8; n++) {
      for (const k of [2, 3]) {
        if (k > n - 1) continue;
        const g = new YutGame(players(n), seeded(n * 7 + k), k);
        for (let i = 0; i < MAX_SECONDS / DT && !g.isFinished; i++) g.update(DT);
        expect(g.isFinished).toBe(true);
        const ranks = g.results().map((r) => r.rank);
        expect([...ranks].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
        if (!g.timedOut) {
          expect(g.arrived).toBe(n - k);
          expect(
            g.order
              .filter((p) => p.leftover)
              .map((p) => p.rank!)
              .sort((a, b) => a - b),
          ).toEqual(Array.from({ length: k }, (_, i) => n - k + i + 1));
        }
      }
    }
  });
});

/** Elimination games with several winners: 1~k등 (start 1) and 꼴등 k명 (start n-k+1), as the lobby makes them */
const bands = (n: number, k: number) => [
  { name: `1~${k}등`, t: 1 },
  { name: `꼴등 ${k}명`, t: n - k + 1 },
];
const inBand = (t: number, k: number) => (r: GameResult) => r.rank >= t && r.rank < t + k;

/** Plays a game to its end and checks it ranks everyone once */
function runToEnd(g: { update(dt: number): unknown; isFinished: boolean; results(): GameResult[] }, label: string) {
  for (let i = 0; i < MAX_SECONDS / DT && !g.isFinished; i++) g.update(DT);
  expect(g.isFinished, `${label} did not finish`).toBe(true);
  const results = g.results();
  expect(results.map((r) => r.rank).sort((a, b) => a - b)).toEqual(
    Array.from({ length: results.length }, (_, i) => i + 1),
  );
  return results;
}

/** Share of games each player pays in, 4 players and 꼴등 2명: 1/2 each */
function expectFairPair(make: (ps: Participant[], t: number, rng: Rng) => Parameters<typeof runToEnd>[0]) {
  const n = 4;
  const games = 300;
  const paid = new Map<string, number>();
  for (let s = 0; s < games; s++) {
    for (const r of runToEnd(make(players(n), n - 1, seeded(20_000 + s)), `seed=${s}`))
      if (r.rank >= n - 1) paid.set(r.participant.id, (paid.get(r.participant.id) ?? 0) + 1);
  }
  for (const p of players(n)) expect((paid.get(p.id) ?? 0) / games, `${p.id} paid share`).toBeGreaterThan(0.38);
  for (const p of players(n)) expect((paid.get(p.id) ?? 0) / games, `${p.id} paid share`).toBeLessThan(0.62);
}

describe('wheel: several winners', () => {
  for (const k of [2, 3]) {
    for (const { name, t } of bands(6, k)) {
      it(`n=6 ${name}: spins stop with ${k} names left, who take the band together`, () => {
        for (let seed = 1; seed <= 20; seed++) {
          const g = new WheelGame(players(6), t, seeded(seed), k);
          const stops: number[] = [];
          for (let i = 0; i < MAX_SECONDS / DT && !g.isFinished; i++)
            for (const e of g.update(DT)) if (e.type === 'stop') stops.push(e.rank);
          const results = runToEnd(g, `seed=${seed}`);
          expect(stops).toEqual(suspenseRankOrder(6, t, k));
          const paying = results.filter(inBand(t, k));
          expect(paying.map((r) => r.participant.id).sort()).toEqual([...g.left].sort());
          expect(g.alive.map((p) => p.participant.id).sort()).toEqual([...g.left].sort());
          for (const r of paying) expect(r.recordLabel).toBe('끝까지 남음');
        }
      });
    }
  }

  it('ends with k names left at every size', () => {
    for (let n = 3; n <= 10; n++) {
      for (const k of [2, 3]) {
        if (k > n - 1) continue;
        for (const { t } of bands(n, k)) {
          const g = new WheelGame(players(n), t, seeded(n * 13 + k), k);
          runToEnd(g, `n=${n} k=${k}`);
          expect(g.left).toHaveLength(k);
        }
      }
    }
  });

  it('gives each player the same chance to pay with 꼴등 2명', () => {
    expectFairPair((ps, t, rng) => new WheelGame(ps, t, rng, 2));
  });

  it('one winner keeps the old ending (k=1)', () => {
    const g = new WheelGame(players(6), 6, seeded(5));
    const results = runToEnd(g, 'k=1');
    expect(g.left).toHaveLength(1);
    expect(results.find((r) => r.rank === 6)?.recordLabel).toBe('마지막까지 남음');
  });
});

describe('sumo: several winners', () => {
  for (const k of [2, 3]) {
    for (const { name, t } of bands(6, k)) {
      it(`n=6 ${name}: the final starts with ${k + 1} left and ends with ${k} in the ring`, () => {
        for (let seed = 1; seed <= 12; seed++) {
          const g = new SumoGame(players(6), t, seeded(seed), k);
          let finalists: string[] = [];
          for (let i = 0; i < MAX_SECONDS / DT && !g.isFinished; i++)
            for (const e of g.update(DT)) if (e.type === 'final') finalists = e.ids;
          const results = runToEnd(g, `seed=${seed}`);
          expect(finalists).toHaveLength(k + 1);
          expect(g.survivors).toHaveLength(k);
          for (const id of g.survivors) expect(finalists).toContain(id);
          expect(results.filter(inBand(t, k)).map((r) => r.participant.id)).toEqual(g.survivors);
        }
      });
    }
  }

  it('ends with k in the ring at every size', () => {
    for (let n = 3; n <= 10; n++) {
      for (const k of [2, 3]) {
        if (k > n - 1) continue;
        for (const { t } of bands(n, k)) {
          const g = new SumoGame(players(n), t, seeded(n * 17 + k), k);
          runToEnd(g, `n=${n} k=${k}`);
          expect(g.survivors).toHaveLength(k);
        }
      }
    }
  });

  it('gives each player the same chance to pay with 꼴등 2명', () => {
    expectFairPair((ps, t, rng) => new SumoGame(ps, t, rng, 2));
  });

  it('one winner keeps the old ending (k=1)', () => {
    const g = new SumoGame(players(6), 1, seeded(5));
    runToEnd(g, 'k=1');
    expect(g.survivors).toHaveLength(1);
  });
});

describe('rps: several winners', () => {
  for (const k of [2, 3]) {
    for (const { name, t } of bands(6, k)) {
      it(`n=6 ${name}: the band edge is the last 결정전`, () => {
        for (let seed = 1; seed <= 30; seed++) {
          const g = new RpsGame(players(6), t, seeded(seed), k);
          const results = runToEnd(g, `seed=${seed}`);
          const group = g.finaleMatch?.group;
          expect(group, `seed=${seed} had no finale`).toBeDefined();
          // the finale decided exactly the edge: one side pays, the other gets away
          expect([group!.lo, group!.hi]).toEqual([g.edge, g.edge + 1]);
          const pair = g.finaleMatch!.pair;
          const finalists = results.filter((r) => r.participant.id === pair.a || r.participant.id === pair.b);
          expect(finalists.filter(inBand(t, k))).toHaveLength(1);
          // nothing was decided after it
          const at = Math.max(...finalists.map((r) => r.finishTime));
          for (const r of results) expect(r.finishTime).toBeLessThanOrEqual(at);
          expect(g.payers.map((p) => p.participant.id)).toEqual(
            results.filter(inBand(t, k)).map((r) => r.participant.id),
          );
        }
      });
    }
  }

  it('keeps the band edge for the finale at every size', () => {
    for (let n = 3; n <= 12; n++) {
      for (const k of [2, 3]) {
        if (k > n - 1) continue;
        for (const { t } of bands(n, k)) {
          const g = new RpsGame(players(n), t, seeded(n * 31 + k + t), k);
          runToEnd(g, `n=${n} k=${k} t=${t}`);
          const group = g.finaleMatch?.group;
          expect([group?.lo, group?.hi], `n=${n} k=${k} t=${t}`).toEqual([g.edge, g.edge + 1]);
        }
      }
    }
  });

  it('gives each player the same chance to pay with 꼴등 2명', () => {
    expectFairPair((ps, t, rng) => new RpsGame(ps, t, rng, 2));
  });

  it('one winner keeps the old 결정전 around the bet rank (k=1)', () => {
    const g = new RpsGame(players(6), 3, seeded(5));
    runToEnd(g, 'k=1');
    const group = g.finaleMatch!.group;
    expect(group.lo <= 3 && 3 <= group.hi && group.hi - group.lo === 1).toBe(true);
  });
});
