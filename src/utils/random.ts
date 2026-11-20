/** Random source a game engine takes, so a server or a test can supply its own */
export type Rng = () => number;

/** High-entropy random float in [0, 1) (Web Crypto when available — browsers, Workers and Node alike) */
export function rand(): number {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const buffer = new Uint32Array(1);
    c.getRandomValues(buffer);
    return buffer[0] / (0xffffffff + 1);
  }
  return Math.random();
}

/** Small seeded PRNG (mulberry32) for reproducible tests and replays */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uniform float in [min, max) */
export function randRange(min: number, max: number, rng: Rng = rand): number {
  return min + rng() * (max - min);
}

/** Uniform integer in [0, n) */
export function randInt(n: number, rng: Rng = rand): number {
  return Math.min(n - 1, Math.floor(rng() * n));
}

/** Fisher–Yates shuffle (returns a new array) */
export function shuffle<T>(items: readonly T[], rng: Rng = rand): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(i + 1, rng);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
