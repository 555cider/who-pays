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
import { YutGame } from './yut/engine';
import { RpsGame } from './rps/engine';
import { CupsGame } from './cups/engine';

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
