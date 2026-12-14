/**
 * Sound synthesis engine using Web Audio API
 * Zero external audio files required, 100% reliable in any browser.
 *
 * Every sound goes through one chain sized for a TV speaker:
 *   effects bus + music bus (ducked under effects) → 55 Hz high-pass → compressor (-20 dB, 4:1)
 *   → make-up gain → master → limiter (-3 dB) → speakers
 * so the many hand-set levels of the games land close together and nothing clips.
 */

import { readString, STORAGE_KEYS, writeString } from '../data/storage';
import { isTv } from './tv';
import { onGamePause } from './pause';

/** Peak level (before the compressor) of the three sizes of sound: UI ticks, hits, the biggest moments */
export const LV = { ui: 0.24, hit: 0.32, big: 0.55 } as const;
/** Background music sits under the effects */
const MUSIC_LEVEL = 0.38;
/** Music level while an effect plays (about -9 dB) */
const DUCK_LEVEL = 0.35;
/** Make-up gain after the compressor and the master level before the limiter */
const MAKEUP = 1.8;
const MASTER = 0.8;
/** Old-style beeps quieter than this are UI ticks (bomb hops, plucks): they don't duck the music */
const DUCK_FROM = 0.1;

/* ---------- synth parts, shared with the background music (bgm.ts) ---------- */

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
/** Two seconds of white noise, made once per context */
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, b);
  }
  return b;
}

const curveCache = new Map<number, Float32Array<ArrayBuffer>>();
/** tanh soft clip: adds the 2nd and 3rd harmonics that let a small TV speaker sound out a low note */
function saturator(ctx: BaseAudioContext, k: number): WaveShaperNode {
  let c = curveCache.get(k);
  if (!c) {
    const n = 1024;
    c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      c[i] = Math.tanh(k * x) / Math.tanh(k);
    }
    curveCache.set(k, c);
  }
  const ws = ctx.createWaveShaper();
  ws.curve = c;
  return ws;
}

/** MIDI note number → Hz */
export const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** Attack-decay envelope into `out`; returns its input */
function env(ctx: BaseAudioContext, out: AudioNode, t: number, peak: number, dur: number, attack = 0.004): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);
  return g;
}

interface ToneOpts {
  type?: OscillatorType;
  f: number;
  t: number;
  dur: number;
  peak: number;
  attack?: number;
}
export function tone(
  ctx: BaseAudioContext,
  out: AudioNode,
  { type = 'sine', f, t, dur, peak, attack = 0.004 }: ToneOpts,
) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.connect(env(ctx, out, t, peak, dur, attack));
  o.start(t);
  o.stop(t + dur + 0.02);
  return o;
}

interface NoiseOpts {
  t: number;
  dur: number;
  peak: number;
  type?: BiquadFilterType;
  f?: number;
  q?: number;
  attack?: number;
}
/** Filtered noise burst; returns the filter (its frequency can be swept) */
export function noise(
  ctx: BaseAudioContext,
  out: AudioNode,
  { t, dur, peak, type = 'bandpass', f = 1800, q = 0.8, attack = 0.002 }: NoiseOpts,
) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(ctx);
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.frequency.setValueAtTime(f, t);
  fl.Q.value = q;
  s.connect(fl);
  fl.connect(env(ctx, out, t, peak, dur, attack));
  s.start(t, Math.random());
  s.stop(t + dur + 0.02);
  return fl;
}

/** Falling sine through the saturator: kick, thud, boom */
export function boom(
  ctx: BaseAudioContext,
  out: AudioNode,
  { t, f0, f1, dur, peak, k = 3 }: { t: number; f0: number; f1: number; dur: number; peak: number; k?: number },
) {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
  const s = saturator(ctx, k);
  o.connect(s);
  s.connect(env(ctx, out, t, peak, dur, 0.003));
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** Two detuned saws through an opening low-pass: a brass stab */
export function brass(
  ctx: BaseAudioContext,
  out: AudioNode,
  { f, t, dur, peak }: { f: number; t: number; dur: number; peak: number },
) {
  const fl = ctx.createBiquadFilter();
  fl.type = 'lowpass';
  fl.Q.value = 1.2;
  fl.frequency.setValueAtTime(700, t);
  fl.frequency.linearRampToValueAtTime(3400, t + 0.05);
  fl.frequency.exponentialRampToValueAtTime(1500, t + Math.max(0.12, dur * 0.6));
  const e = ctx.createGain();
  e.gain.setValueAtTime(0.0001, t);
  e.gain.linearRampToValueAtTime(peak, t + 0.02);
  e.gain.setValueAtTime(peak * 0.85, t + Math.max(0.03, dur - 0.12));
  e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  fl.connect(e);
  e.connect(out);
  [-7, 7].forEach((dt) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.detune.value = dt;
    o.connect(fl);
    o.start(t);
    o.stop(t + dur + 0.02);
  });
}

/* ---------- engine ---------- */

interface Chain {
  /** Effects go here */
  sfx: GainNode;
  /** Background music goes here */
  music: GainNode;
  /** Lowers the music while effects play */
  duck: GainNode;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private chain: Chain | null = null;
  private isMuted: boolean = false;
  /** A game paused under a dialog: the context is suspended (music and notes in flight hold) and new sounds drop */
  private paused = false;
  private musicOn: boolean;
  private duckUntil = 0;
  private listeners = new Set<() => void>();

  constructor() {
    // Saved muted state (read safely: a blocked storage must not stop the app from loading)
    this.isMuted = readString(STORAGE_KEYS.soundMuted) === 'true';
    // Music is on by default only on the TV, where the room listens; phones and laptops start quiet
    const music = readString(STORAGE_KEYS.musicOn);
    this.musicOn = music === null ? isTv : music === 'true';
    onGamePause((on) => {
      this.paused = on;
      if (this.ctx) (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
    });
  }

  private getContext(): AudioContext | null {
    if (this.isMuted || this.paused) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.chain = buildChain(this.ctx);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Where an effect connects: the effects bus. `duckFor` (seconds) lowers the music for that long, then brings it
   * back over about a second.
   */
  private out(ctx: AudioContext, duckFor = 0): AudioNode {
    const chain = this.chain!;
    if (duckFor > 0) {
      const p = chain.duck.gain;
      const now = ctx.currentTime;
      this.duckUntil = Math.max(this.duckUntil, now + duckFor);
      p.cancelScheduledValues(now);
      p.setValueAtTime(p.value, now);
      p.setTargetAtTime(DUCK_LEVEL, now, 0.03);
      p.setTargetAtTime(1, this.duckUntil, 0.25);
    }
    return chain.sfx;
  }

  /** One stoppable sound: its own gain on the effects bus, faded out by the returned function */
  private voice(ctx: AudioContext, duckFor: number): { out: GainNode; stop: () => void } {
    const out = ctx.createGain();
    out.connect(this.out(ctx, duckFor));
    let stopped = false;
    return {
      out,
      stop: () => {
        if (stopped) return;
        stopped = true;
        try {
          out.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
          setTimeout(() => out.disconnect(), 300);
        } catch {
          // Context already closed
        }
      },
    };
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  /** Called whenever mute or the music setting changes */
  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public getIsMuted(): boolean {
    return this.isMuted;
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    writeString(STORAGE_KEYS.soundMuted, String(this.isMuted));
    if (!this.isMuted) {
      this.getContext();
      // Play brief test pip
      this.playBeep(523.25, 0.1, 'sine', 0.1);
    }
    this.notify();
    return this.isMuted;
  }

  public getMusicOn(): boolean {
    return this.musicOn;
  }

  public toggleMusic(): boolean {
    this.musicOn = !this.musicOn;
    writeString(STORAGE_KEYS.musicOn, String(this.musicOn));
    this.notify();
    return this.musicOn;
  }

  /** The music bus, or null while muted or with music off */
  public musicOut(): { ctx: AudioContext; out: AudioNode } | null {
    if (!this.musicOn) return null;
    const ctx = this.getContext();
    return ctx ? { ctx, out: this.chain!.music } : null;
  }

  /**
   * Play standard tone. `duck` false keeps the music level (beats repeated under the music, as a heartbeat)
   */
  private playTone(freq: number, duration: number, type: OscillatorType = 'sine', gainVal: number = 0.15, duck = true) {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);

      gain.gain.setValueAtTime(gainVal, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

      osc.connect(gain);
      gain.connect(this.out(ctx, duck && gainVal >= DUCK_FROM ? duration : 0));

      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // AudioContext policy errors ignored
    }
  }

  public playBeep(freq = 440, duration = 0.15, type: OscillatorType = 'sine', gain = 0.15, duck = true) {
    this.playTone(freq, duration, type, gain, duck);
  }

  /**
   * Countdown numbers: 3, 2, 1 (wood block: triangle + octave + click)
   */
  public playCountdownNumber(count: number) {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const f = count === 1 ? 587.33 : count === 2 ? 523.25 : 440; // D5, C5, A4
      const out = this.out(ctx, 0.32);
      const t = ctx.currentTime;
      tone(ctx, out, { type: 'triangle', f, t, dur: 0.32, peak: LV.hit * 0.8 });
      tone(ctx, out, { f: f * 2, t, dur: 0.12, peak: LV.hit * 0.35 });
      noise(ctx, out, { t, dur: 0.03, peak: LV.hit * 0.4, type: 'highpass', f: 2500 });
    } catch {
      // Silent catch
    }
  }

  /**
   * Countdown GO!: bright brass chord, rising whistle and a kick
   */
  public playGo() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const out = this.out(ctx, 0.55);
      const t = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f) => brass(ctx, out, { f, t, dur: 0.55, peak: LV.hit * 0.22 }));
      const w = tone(ctx, out, { f: 900, t, dur: 0.35, peak: LV.hit * 0.25 });
      w.frequency.exponentialRampToValueAtTime(1800, t + 0.25);
      boom(ctx, out, { t, f0: 150, f1: 70, dur: 0.25, peak: LV.hit * 0.6 });
    } catch {
      // Silent catch
    }
  }

  /**
   * Sports whistle sound
   */
  public playWhistle() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      // Modulation for whistle trill
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 32; // trill rate
      lfoGain.gain.value = 50; // depth

      lfo.connect(osc.frequency);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2600, now);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.linearRampToValueAtTime(0.25, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

      osc.connect(gain);
      gain.connect(this.out(ctx, 0.35));

      lfo.start(now);
      osc.start(now);
      lfo.stop(now + 0.35);
      osc.stop(now + 0.35);
    } catch {
      // Silent catch
    }
  }

  /**
   * Subtle overtaking whoosh
   */
  public playWhoosh() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(800, now + 0.15);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

      osc.connect(gain);
      gain.connect(this.out(ctx));

      osc.start(now);
      osc.stop(now + 0.2);
    } catch {
      // Silent catch
    }
  }

  /**
   * Runner finish line bell/chime
   */
  public playFinishLine(isFirst: boolean) {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const freqs = isFirst ? [1046.5, 1318.51, 1567.98, 2093] : [880, 1108];
      const out = this.out(ctx, isFirst ? 0.8 : 0);
      freqs.forEach((f, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.06);

        gain.gain.setValueAtTime(isFirst ? 0.2 : 0.1, now + i * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + (isFirst ? 0.6 : 0.3));

        osc.connect(gain);
        gain.connect(out);

        osc.start(now + i * 0.06);
        osc.stop(now + i * 0.06 + (isFirst ? 0.6 : 0.3));
      });
    } catch {
      // Silent catch
    }
  }

  /**
   * Alarm blip when the runner in the bet's danger rank changes
   */
  public playDangerSwap() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const out = this.out(ctx);
      [740, 520].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(f, now + i * 0.08);
        gain.gain.setValueAtTime(0.06, now + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.09);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.09);
      });
    } catch {
      // Silent catch
    }
  }

  /**
   * The bet rank is decided (당첨!): a crash with a clashing brass stab, then a muted trombone sagging down
   * with a wobble on the last note
   */
  public playBusted() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const t = ctx.currentTime;
      const out = this.out(ctx, 3.2);
      boom(ctx, out, { t, f0: 180, f1: 50, dur: 0.7, peak: LV.big, k: 4 });
      noise(ctx, out, { t, dur: 1.3, peak: LV.big * 0.45, type: 'highpass', f: 3500 });
      [233.08, 246.94, 329.63].forEach((f) => brass(ctx, out, { f, t, dur: 0.4, peak: LV.hit * 0.3 }));
      const notes = [392, 369.99, 349.23, 329.63];
      const at = [0.55, 0.93, 1.31, 1.69];
      const durs = [0.34, 0.34, 0.34, 1.3];
      notes.forEach((f, i) => {
        const ti = t + at[i];
        const du = durs[i];
        // wah-wah mute
        const fl = ctx.createBiquadFilter();
        fl.type = 'lowpass';
        fl.Q.value = 4;
        fl.frequency.setValueAtTime(450, ti);
        fl.frequency.linearRampToValueAtTime(1700, ti + 0.1);
        fl.frequency.exponentialRampToValueAtTime(600, ti + du);
        fl.connect(env(ctx, out, ti, LV.hit * 0.55, du, 0.03));
        let wobble: GainNode | null = null;
        if (i === notes.length - 1) {
          const lfo = ctx.createOscillator();
          lfo.frequency.value = 5.5;
          wobble = ctx.createGain();
          wobble.gain.setValueAtTime(0, ti);
          wobble.gain.linearRampToValueAtTime(9, ti + 0.4);
          lfo.connect(wobble);
          lfo.start(ti);
          lfo.stop(ti + du);
        }
        [-8, 8].forEach((dt) => {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = f;
          o.detune.value = dt;
          wobble?.connect(o.frequency);
          o.connect(fl);
          o.start(ti);
          o.stop(ti + du + 0.02);
        });
      });
    } catch {
      // Silent catch
    }
  }

  /**
   * Explosion: sweeping low-passed noise, a saturated low boom and a hiss of debris (bomb game)
   */
  public playExplosion() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const t = ctx.currentTime;
      const out = this.out(ctx, 1.2);
      const fl = noise(ctx, out, { t, dur: 1.0, peak: LV.big * 0.9, type: 'lowpass', f: 3200, q: 0.5, attack: 0.003 });
      fl.frequency.exponentialRampToValueAtTime(260, t + 0.85);
      boom(ctx, out, { t, f0: 150, f1: 42, dur: 0.7, peak: LV.big, k: 4 });
      noise(ctx, out, { t: t + 0.05, dur: 0.6, peak: LV.ui * 0.6, type: 'highpass', f: 3000 });
    } catch {
      // Silent catch
    }
  }

  /**
   * Short pluck for marble bumper hits / bomb passes. pitch 0..1 maps to low..high.
   */
  public playPluck(pitch = 0.5, gain = 0.06) {
    this.playTone(320 + pitch * 900, 0.07, 'triangle', gain);
  }

  /**
   * Short tick for the reveal roulette: a clicky noise tap over a short square
   */
  public playTick() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const out = this.out(ctx);
      const t = ctx.currentTime;
      noise(ctx, out, { t, dur: 0.045, peak: LV.ui, f: 2600, q: 3 });
      tone(ctx, out, { type: 'square', f: 1200, t, dur: 0.035, peak: LV.ui * 0.35 });
    } catch {
      // Silent catch
    }
  }

  /**
   * Crescendo snare-style drumroll. Returns a stop function.
   */
  public playDrumroll(duration: number): () => void {
    const ctx = this.getContext();
    if (!ctx) return () => {};

    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx);
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      // Individual hits every 45ms, swelling toward the end
      for (let t = 0; t < duration; t += 0.045) {
        const peak = 0.04 + 0.16 * (t / duration);
        gain.gain.setValueAtTime(peak, now + t);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.04);
      }

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.out(ctx, duration));
      src.start(now);
      src.stop(now + duration);

      return () => {
        try {
          src.stop();
        } catch {
          // Already stopped
        }
      };
    } catch {
      return () => {};
    }
  }

  /**
   * Before a reveal: a heartbeat that speeds up (first 55 %), a drumroll that slows down (33 %), then silence
   * (the last 8 %), the reveal landing at `durationSec`. Built for about 7 s; at least 3 s. Returns a stop function.
   */
  public playHeartbeatReveal(durationSec = 7.3): () => void {
    const ctx = this.getContext();
    if (!ctx) return () => {};
    try {
      const total = Math.max(3, durationSec);
      const beatEnd = total * 0.55;
      const rollAt = total * 0.59;
      const rollEnd = total * 0.92;
      const v = this.voice(ctx, total);
      const t = ctx.currentTime + 0.02;
      let bt = t;
      let gap = 0.95;
      while (bt < t + beatEnd) {
        boom(ctx, v.out, { t: bt, f0: 95, f1: 52, dur: 0.16, peak: LV.hit, k: 4 });
        noise(ctx, v.out, { t: bt, dur: 0.06, peak: LV.hit * 0.35, type: 'lowpass', f: 300 });
        boom(ctx, v.out, { t: bt + 0.2, f0: 85, f1: 50, dur: 0.18, peak: LV.hit * 0.7, k: 4 });
        bt += gap;
        gap = Math.max(0.5, gap * 0.9);
      }
      let rt = t + rollAt;
      let d = 0.03;
      for (let i = 0; rt < t + rollEnd; i++) {
        noise(ctx, v.out, { t: rt, dur: 0.06, peak: LV.hit * (0.55 + 0.25 * (i % 2)), f: 1900, q: 0.9 });
        rt += d;
        d *= 1.07;
      }
      return v.stop;
    } catch {
      return () => {};
    }
  }

  /**
   * Big reveal hit: low boom + bright chord
   */
  public playReveal() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const out = this.out(ctx, 0.9);
      const boom = ctx.createOscillator();
      const boomGain = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(140, now);
      boom.frequency.exponentialRampToValueAtTime(45, now + 0.4);
      boomGain.gain.setValueAtTime(0.5, now);
      boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      boom.connect(boomGain);
      boomGain.connect(out);
      boom.start(now);
      boom.stop(now + 0.5);

      [523.25, 659.25, 783.99, 1046.5].forEach((f) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.9);
      });
    } catch {
      // Silent catch
    }
  }

  /**
   * Full victory fanfare when all finished: three brass pickups, a lift, then a held chord over a timpani hit
   */
  public playVictoryFanfare() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const t = ctx.currentTime;
      const out = this.out(ctx, 2.5);
      [0, 0.13, 0.26].forEach((d) => {
        brass(ctx, out, { f: 392, t: t + d, dur: 0.11, peak: LV.hit * 0.5 });
        noise(ctx, out, { t: t + d, dur: 0.08, peak: LV.ui * 0.6, f: 2000 });
      });
      brass(ctx, out, { f: 523.25, t: t + 0.39, dur: 0.3, peak: LV.hit * 0.5 });
      const c = t + 0.75;
      [261.63, 392, 523.25, 659.25, 783.99].forEach((f) => brass(ctx, out, { f, t: c, dur: 1.6, peak: LV.hit * 0.24 }));
      boom(ctx, out, { t: c, f0: 110, f1: 90, dur: 0.6, peak: LV.hit * 0.8, k: 2 });
      noise(ctx, out, { t: c, dur: 1.4, peak: LV.hit * 0.35, type: 'highpass', f: 4000 });
    } catch {
      // Silent catch
    }
  }

  /**
   * Body-on-body thud for the sumo ring. power 0..1 maps to soft..heavy. `duck` false keeps the music level (a
   * heartbeat repeated through a whole final would make the music pump).
   */
  public playThud(power = 0.5, duck = true) {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const t = ctx.currentTime;
      const p = Math.max(0, Math.min(1, power));
      const out = this.out(ctx, duck ? 0.3 : 0);
      boom(ctx, out, { t, f0: 140 + p * 60, f1: 65, dur: 0.26, peak: LV.hit * (0.5 + 1.5 * p), k: 3 });
      noise(ctx, out, { t, dur: 0.06, peak: LV.hit * (0.2 + 0.5 * p), type: 'lowpass', f: 900 });
    } catch {
      // Silent catch
    }
  }
}

function buildChain(ctx: AudioContext): Chain {
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 55;
  hp.Q.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.knee.value = 8;
  comp.ratio.value = 4;
  comp.attack.value = 0.004;
  comp.release.value = 0.25;
  const makeup = ctx.createGain();
  makeup.gain.value = MAKEUP;
  const master = ctx.createGain();
  master.gain.value = MASTER;
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -3;
  limit.knee.value = 0;
  limit.ratio.value = 20;
  limit.attack.value = 0.001;
  limit.release.value = 0.1;
  hp.connect(comp);
  comp.connect(makeup);
  makeup.connect(master);
  master.connect(limit);
  limit.connect(ctx.destination);

  const sfx = ctx.createGain();
  sfx.connect(hp);
  const duck = ctx.createGain();
  duck.connect(hp);
  const music = ctx.createGain();
  music.gain.value = MUSIC_LEVEL;
  music.connect(duck);
  return { sfx, music, duck };
}

export const sound = new SoundEngine();
