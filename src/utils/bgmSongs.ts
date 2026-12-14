/**
 * The songs of `bgm.ts`, written as step functions and synthesized live (no audio files). Each opens plain, adds its
 * melody after a few bars and, in 마지막 구간, speeds up with more instruments.
 */

import { boom, brass, midi, noise, tone } from './sound';

export type BgmKind = 'race' | 'bomb' | 'market' | 'duel' | 'show' | 'folk';

export interface Song {
  /** BPM at the start, and where 마지막 구간 speeds up to */
  base: number;
  fast: number;
  bars: number;
  /** Steps in a bar: 16 (four beats of 4, the default) or 12 (four beats of 3) */
  steps?: 12 | 16;
  /** One step: s = step in the bar, sd = step length in seconds, fin = 마지막 구간 */
  step(ctx: AudioContext, out: AudioNode, s: number, bar: number, t: number, sd: number, fin: boolean): void;
}

const RACE_MEL = [
  [72, -1, 76, 79, 76, -1, 72, -1],
  [69, -1, 72, 76, 72, -1, 69, -1],
  [65, 69, 72, 77, 76, -1, 72, -1],
  [74, -1, 71, 74, 79, -1, -1, -1],
  [72, 76, 79, 84, 79, 76, 72, -1],
  [69, 72, 76, 81, 76, 72, 69, -1],
  [77, -1, 76, -1, 74, -1, 72, -1],
  [71, 74, 79, -1, 74, -1, 71, -1],
];
const RACE_ROOT = [48, 45, 41, 43, 48, 45, 41, 43];
const RACE_CHORD = [
  [60, 64, 67],
  [57, 60, 64],
  [57, 60, 65],
  [59, 62, 67],
];
const BOMB_ROOT = [45, 45, 41, 40, 45, 45, 46, 40];
const BOMB_CHORD: Record<number, number[]> = { 45: [57, 60, 64], 41: [53, 57, 60], 40: [52, 56, 59], 46: [53, 58, 62] };

const MARKET_ROOT = [43, 43, 48, 43, 40, 48, 50, 43];
const MARKET_CHORD: Record<number, number[]> = {
  43: [59, 62, 67],
  48: [60, 64, 67],
  40: [59, 64, 67],
  50: [57, 62, 66],
};
const MARKET_MEL = [
  [74, -1, 74, 76, 79, -1, 76, 74],
  [71, -1, 74, -1, 71, 69, 67, -1],
  [76, -1, 76, 79, 81, -1, 79, 76],
  [74, -1, -1, -1, -1, -1, -1, -1],
  [71, -1, 71, 74, 76, -1, 74, 71],
  [72, -1, 76, -1, 79, 76, 74, -1],
  [74, 76, 74, 71, 69, -1, 71, 69],
  [67, -1, -1, -1, -1, -1, -1, -1],
];
/** 2 = the big drum, 1 = the rim side of it */
const DUEL_DRUM = [
  [2, 0, 0, 1, 0, 0, 2, 0, 2, 0, 1, 0, 1, 0, 0, 0],
  [2, 0, 0, 1, 0, 0, 2, 0, 2, 0, 2, 1, 2, 1, 2, 1],
];
const DUEL_ROOT = [38, 38, 41, 36, 38, 38, 43, 45];
const DUEL_MEL = [
  [74, -1, 72, 69, -1, 67, 69, -1],
  [65, -1, 67, 69, -1, -1, -1, -1],
  [74, -1, 77, 74, -1, 72, 69, -1],
  [67, 69, 67, 65, 62, -1, -1, -1],
];
const SHOW_WALK = [
  [41, 45, 48, 50],
  [46, 50, 53, 52],
  [43, 46, 50, 53],
  [48, 46, 45, 43],
];
const SHOW_CHORD = [
  [57, 60, 65],
  [58, 62, 65],
  [58, 62, 67],
  [58, 64, 67],
];
const SHOW_MEL = [
  [72, -1, 69, 72, -1, 74, 72, -1],
  [70, -1, -1, 74, 77, -1, 74, -1],
  [74, -1, 70, 74, -1, 77, 74, -1],
  [76, 74, 72, 70, 67, -1, -1, -1],
];
const FOLK_ROOT = [45, 45, 50, 40];
const FOLK_MEL = [
  [69, -1, -1, 72, -1, 74, 76, -1, -1, 74, -1, 72],
  [74, -1, -1, 72, -1, 69, 67, -1, -1, 69, -1, -1],
  [76, -1, -1, 79, -1, 76, 74, -1, -1, 76, -1, 74],
  [72, -1, 74, 72, -1, 69, 69, -1, -1, -1, -1, -1],
];

const lowpass = (ctx: AudioContext, out: AudioNode, f: number) => {
  const fl = ctx.createBiquadFilter();
  fl.type = 'lowpass';
  fl.frequency.value = f;
  fl.connect(out);
  return fl;
};

export const SONGS: Record<BgmKind, Song> = {
  /** Upbeat, C major, 132 → 168 BPM: kick, clap, hats, bass, offbeat chords; the melody from bar 9 */
  race: {
    base: 132,
    fast: 168,
    bars: 16,
    step(ctx, out, s, bar, t, sd, fin) {
      const b8 = bar % 8;
      if (s === 0 || s === 8 || (fin && s % 4 === 0) || s === 10)
        boom(ctx, out, { t, f0: 140, f1: 50, dur: 0.14, peak: 0.5, k: 2 });
      if (s === 4 || s === 12 || (fin && b8 === 7 && s >= 12))
        noise(ctx, out, { t, dur: 0.12, peak: 0.32, f: 1800, q: 0.7 });
      if (s % 2 === 0 || fin)
        noise(ctx, out, { t, dur: 0.035, peak: s % 4 === 2 ? 0.16 : 0.09, type: 'highpass', f: 7000 });
      if (s % 2 === 0) {
        const r = RACE_ROOT[b8] + (s % 4 === 0 ? 0 : 12);
        tone(ctx, lowpass(ctx, out, 1000), { type: 'sawtooth', f: midi(r), t, dur: sd * 1.6, peak: 0.28 });
        const m = RACE_MEL[b8][s / 2];
        if (m > 0 && (bar >= 8 || fin)) {
          tone(ctx, out, { type: 'square', f: midi(m), t, dur: sd * 1.8, peak: 0.07 });
          if (fin) tone(ctx, out, { type: 'triangle', f: midi(m + 12), t, dur: sd * 1.5, peak: 0.08 });
        }
      }
      if (s % 4 === 2)
        RACE_CHORD[b8 % 4].forEach((n) =>
          tone(ctx, out, { type: 'triangle', f: midi(n), t, dur: sd * 1.2, peak: 0.07 }),
        );
    },
  },
  /** Tense, A minor, 100 → 150 BPM: clock ticks, pulsing bass, a slow pad, a brass stab every 4 bars */
  bomb: {
    base: 100,
    fast: 150,
    bars: 16,
    step(ctx, out, s, bar, t, sd, fin) {
      const b8 = bar % 8;
      const root = BOMB_ROOT[b8];
      if (s % 4 === 0 || (fin && s % 2 === 0)) noise(ctx, out, { t, dur: 0.025, peak: 0.28, f: 3600, q: 5 });
      else if (s % 4 === 2 || fin) noise(ctx, out, { t, dur: 0.025, peak: 0.22, f: 2200, q: 5 });
      if (s === 0 || s === 8 || (fin && s % 4 === 0))
        boom(ctx, out, { t, f0: 90, f1: 50, dur: 0.16, peak: 0.45, k: 3 });
      if (s % 2 === 0 || fin) {
        const f = midi(root + (s !== 0 && s % 8 === 6 ? 12 : 0));
        tone(ctx, lowpass(ctx, out, fin ? 900 : 600), {
          type: 'sawtooth',
          f,
          t,
          dur: sd * 1.1,
          peak: s === 0 ? 0.36 : 0.26,
        });
      }
      if (s === 0) {
        const fl = lowpass(ctx, out, 900);
        const len = sd * 16;
        BOMB_CHORD[root].forEach((n) =>
          [-9, 9].forEach((dt) => {
            const o = ctx.createOscillator();
            o.type = 'sawtooth';
            o.frequency.value = midi(n);
            o.detune.value = dt;
            const e = ctx.createGain();
            e.gain.setValueAtTime(0.0001, t);
            e.gain.linearRampToValueAtTime(0.03, t + len * 0.3);
            e.gain.setValueAtTime(0.03, t + len * 0.8);
            e.gain.linearRampToValueAtTime(0.0001, t + len);
            o.connect(e);
            e.connect(fl);
            o.start(t);
            o.stop(t + len + 0.02);
          }),
        );
      }
      if (b8 % 4 === 3 && s === 12)
        [57, 58, 63].forEach((n) => brass(ctx, out, { f: midi(n), t, dur: 0.25, peak: 0.06 }));
      if (fin && s % 2 === 0)
        tone(ctx, out, { type: 'square', f: midi(s % 4 === 0 ? 76 : 77), t, dur: sd * 0.9, peak: 0.045 });
    },
  },
  /**
   * Night-market trot, G pentatonic, 126 → 156 BPM: 쿵짝 bass and chords, an accordion-like lead from bar 5,
   * a bell answering it
   */
  market: {
    base: 126,
    fast: 156,
    bars: 16,
    step(ctx, out, s, bar, t, sd, fin) {
      const b8 = bar % 8;
      const root = MARKET_ROOT[b8];
      if (s % 8 === 0) boom(ctx, out, { t, f0: 130, f1: 52, dur: 0.14, peak: 0.46, k: 2 });
      if (s % 8 === 4) noise(ctx, out, { t, dur: 0.1, peak: 0.26, f: 1900, q: 0.7 });
      if (s % 4 === 2 || fin) noise(ctx, out, { t, dur: 0.03, peak: 0.1, type: 'highpass', f: 7500 });
      // 쿵: root and fifth; 짝: the chord
      if (s % 8 === 0 || (fin && s % 8 === 6))
        tone(ctx, lowpass(ctx, out, 900), {
          type: 'sawtooth',
          f: midi(root - (s === 8 ? 5 : 0)),
          t,
          dur: sd * 3,
          peak: 0.3,
        });
      if (s % 8 === 4)
        MARKET_CHORD[root].forEach((n) =>
          tone(ctx, out, { type: 'triangle', f: midi(n), t, dur: sd * 1.6, peak: 0.075 }),
        );
      if (s % 2 === 0) {
        const m = MARKET_MEL[b8][s / 2];
        if (m > 0 && (bar >= 4 || fin))
          [-8, 8].forEach((dt) => {
            const o = tone(ctx, lowpass(ctx, out, 2400), {
              type: 'sawtooth',
              f: midi(m),
              t,
              dur: sd * 2.4,
              peak: 0.05,
              attack: 0.02,
            });
            o.detune.value = dt;
          });
        if (bar % 4 === 3 && s >= 8)
          tone(ctx, out, { f: midi([91, 88, 86, 83][(s - 8) / 2]), t, dur: 0.35, peak: 0.07 });
      }
    },
  },
  /** Drums of a duel, D minor pentatonic, 96 → 138 BPM: big drums, wooden clacks, a low horn call every 4 bars */
  duel: {
    base: 96,
    fast: 138,
    bars: 16,
    step(ctx, out, s, bar, t, sd, fin) {
      const b4 = bar % 4;
      const hit = DUEL_DRUM[b4 === 3 ? 1 : 0][s];
      if (hit)
        boom(ctx, out, { t, f0: hit > 1 ? 120 : 165, f1: hit > 1 ? 46 : 78, dur: 0.24, peak: hit > 1 ? 0.5 : 0.26 });
      if (s % 4 === 2 || (fin && s % 2 === 0)) noise(ctx, out, { t, dur: 0.03, peak: 0.16, f: 2600, q: 6 });
      if (fin && s % 4 === 0) noise(ctx, out, { t, dur: 0.09, peak: 0.2, f: 1500, q: 0.8 });
      const root = DUEL_ROOT[bar % 8];
      if (s === 0 || s === 6 || s === 10 || (fin && s % 2 === 0))
        tone(ctx, lowpass(ctx, out, 700), { type: 'sawtooth', f: midi(root), t, dur: sd * 1.8, peak: 0.3 });
      if (b4 === 0 && (s === 0 || s === 6 || s === 8))
        brass(ctx, out, {
          f: midi([50, 53, 57][s === 0 ? 0 : s === 6 ? 1 : 2]),
          t,
          dur: sd * (s === 8 ? 7 : 2),
          peak: 0.07,
        });
      const m = bar >= 4 || fin ? DUEL_MEL[b4][s >> 1] : -1;
      if (s % 2 === 0 && m > 0) {
        // plucked string: a short noise at the touch, then the note
        noise(ctx, out, { t, dur: 0.015, peak: 0.06, f: 3000, q: 1 });
        tone(ctx, out, { type: 'triangle', f: midi(m), t, dur: 0.32, peak: 0.12, attack: 0.002 });
      }
    },
  },
  /** Game show swing, F major, 132 → 160 BPM: walking bass, brushed hats on the swung eighths, brass stabs */
  show: {
    base: 132,
    fast: 160,
    bars: 16,
    step(ctx, out, s, bar, t, sd, fin) {
      const b4 = bar % 4;
      // the off eighth comes late: swing
      const at = s % 4 === 2 ? t + sd * 0.66 : t;
      if (s % 4 === 0) {
        tone(ctx, lowpass(ctx, out, 800), {
          type: 'triangle',
          f: midi(SHOW_WALK[b4][s / 4]),
          t,
          dur: sd * 3.6,
          peak: 0.42,
        });
        noise(ctx, out, { t, dur: 0.05, peak: s % 8 === 4 ? 0.16 : 0.08, type: 'highpass', f: 6500 });
      }
      if (s % 4 === 2) noise(ctx, out, { t: at, dur: 0.03, peak: 0.09, type: 'highpass', f: 7500 });
      if (s === 0 || s === 8 || (fin && s % 4 === 0))
        boom(ctx, out, { t, f0: 120, f1: 50, dur: 0.12, peak: 0.34, k: 2 });
      if (s === 4 || s === 12) noise(ctx, out, { t, dur: 0.11, peak: 0.24, f: 1700, q: 0.7 });
      if ((bar % 2 === 1 && (s === 6 || s === 12)) || (fin && s === 2))
        SHOW_CHORD[b4].forEach((n) => brass(ctx, out, { f: midi(n), t: s % 4 === 2 ? at : t, dur: 0.16, peak: 0.045 }));
      const m = bar >= 4 || fin ? SHOW_MEL[bar % 4][s >> 1] : -1;
      if (s % 2 === 0 && m > 0) tone(ctx, out, { type: 'square', f: midi(m), t: at, dur: sd * 1.7, peak: 0.055 });
    },
  },
  /**
   * 굿거리 feel, 12 steps a bar, A pentatonic (라도레미솔), 88 → 124 BPM: 장구 (the low left hand, the sharp right),
   * a plucked 가야금 line from bar 3, 징 at the head of every 4 bars
   */
  folk: {
    base: 88,
    fast: 124,
    bars: 16,
    steps: 12,
    step(ctx, out, s, bar, t, sd, fin) {
      const low = s === 0 || s === 6 || (bar % 4 === 3 && s === 9);
      const high = s === 0 || s === 3 || s === 5 || s === 8 || s === 9 || s === 11 || (fin && s % 2 === 0);
      if (low) boom(ctx, out, { t, f0: 150, f1: 72, dur: 0.22, peak: 0.5, k: 2 });
      if (high) noise(ctx, out, { t, dur: 0.045, peak: s % 3 === 0 ? 0.3 : 0.16, f: 1250, q: 2.4 });
      if (s === 0 && bar % 4 === 0)
        [1, 1.51, 2.02].forEach((k, i) =>
          tone(ctx, out, { f: 138 * k, t, dur: 2.4, peak: 0.13 / (i + 1), attack: 0.03 }),
        );
      if (s === 0 || s === 6)
        tone(ctx, lowpass(ctx, out, 700), {
          type: 'triangle',
          f: midi(FOLK_ROOT[bar % 4] + (s === 6 ? 7 : 0)),
          t,
          dur: sd * 4,
          peak: 0.3,
        });
      const m = bar >= 2 || fin ? FOLK_MEL[bar % 4][s] : -1;
      if (m > 0) {
        noise(ctx, out, { t, dur: 0.012, peak: 0.08, f: 3200, q: 1 });
        const o = tone(ctx, out, { type: 'triangle', f: midi(m), t, dur: 0.5, peak: 0.17, attack: 0.002 });
        // 농현: the string is pressed after the pluck
        if (s === 0 || s === 6) {
          o.frequency.setValueAtTime(midi(m), t + sd);
          o.frequency.linearRampToValueAtTime(midi(m + 0.6), t + sd * 1.4);
          o.frequency.linearRampToValueAtTime(midi(m), t + sd * 1.9);
        }
        if (fin) tone(ctx, out, { f: midi(m + 12), t, dur: 0.25, peak: 0.05 });
      }
    },
  },
};
