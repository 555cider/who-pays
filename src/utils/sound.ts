/**
 * Sound synthesis engine using Web Audio API
 * Zero external audio files required, 100% reliable in any browser.
 */

import { readString, STORAGE_KEYS, writeString } from '../data/storage';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;

  constructor() {
    // Saved muted state (read safely: a blocked storage must not stop the app from loading)
    this.isMuted = readString(STORAGE_KEYS.soundMuted) === 'true';
  }

  private getContext(): AudioContext | null {
    if (this.isMuted) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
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
    return this.isMuted;
  }

  /**
   * Play standard tone
   */
  private playTone(freq: number, duration: number, type: OscillatorType = 'sine', gainVal: number = 0.15) {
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
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // AudioContext policy errors ignored
    }
  }

  public playBeep(freq = 440, duration = 0.15, type: OscillatorType = 'sine', gain = 0.15) {
    this.playTone(freq, duration, type, gain);
  }

  /**
   * Countdown numbers: 3, 2, 1
   */
  public playCountdownNumber(count: number) {
    if (this.isMuted) return;
    const freq = count === 1 ? 587.33 : count === 2 ? 523.25 : 440; // D5, C5, A4
    this.playTone(freq, 0.25, 'triangle', 0.2);
  }

  /**
   * Countdown GO!
   */
  public playGo() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      // Play dual-tone whistle & energetic chord
      const now = ctx.currentTime;
      [880, 1174.66, 1760].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.04);
        gain.gain.setValueAtTime(0.2, now + idx * 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.04 + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.04);
        osc.stop(now + idx * 0.04 + 0.45);
      });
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
      gain.connect(ctx.destination);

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
      gain.connect(ctx.destination);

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
      freqs.forEach((f, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.06);

        gain.gain.setValueAtTime(isFirst ? 0.2 : 0.1, now + i * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + (isFirst ? 0.6 : 0.3));

        osc.connect(gain);
        gain.connect(ctx.destination);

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
      [740, 520].forEach((f, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(f, now + i * 0.08);
        gain.gain.setValueAtTime(0.06, now + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.09);
      });
    } catch {
      // Silent catch
    }
  }

  /**
   * Comedic "wah-wah" when the bet target rank is decided on the track
   */
  public playBusted() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const notes = [
        { f: 392, time: 0, dur: 0.22 },
        { f: 370, time: 0.24, dur: 0.22 },
        { f: 349.23, time: 0.48, dur: 0.22 },
        { f: 329.63, time: 0.72, dur: 0.6 },
      ];
      notes.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(n.f, now + n.time);
        gain.gain.setValueAtTime(0.07, now + n.time);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.time + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.time);
        osc.stop(now + n.time + n.dur);
      });
    } catch {
      // Silent catch
    }
  }

  /**
   * Explosion: filtered noise burst with a low thump (bomb game)
   */
  public playExplosion() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * 0.7);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(200, now + 0.6);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.5, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);

      const osc = ctx.createOscillator();
      const oGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.exponentialRampToValueAtTime(35, now + 0.5);
      oGain.gain.setValueAtTime(0.45, now);
      oGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      osc.connect(oGain);
      oGain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.5);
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
   * Short tick for the reveal roulette
   */
  public playTick() {
    this.playTone(1200, 0.04, 'square', 0.04);
  }

  /**
   * Crescendo snare-style drumroll. Returns a stop function.
   */
  public playDrumroll(duration: number): () => void {
    const ctx = this.getContext();
    if (!ctx) return () => {};

    try {
      const now = ctx.currentTime;
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      const src = ctx.createBufferSource();
      src.buffer = buffer;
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
      gain.connect(ctx.destination);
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
   * Big reveal hit: low boom + bright chord
   */
  public playReveal() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const boom = ctx.createOscillator();
      const boomGain = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(140, now);
      boom.frequency.exponentialRampToValueAtTime(45, now + 0.4);
      boomGain.gain.setValueAtTime(0.5, now);
      boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      boom.connect(boomGain);
      boomGain.connect(ctx.destination);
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
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.9);
      });
    } catch {
      // Silent catch
    }
  }

  /**
   * Full victory fanfare when all finished
   */
  public playVictoryFanfare() {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      // Fanfare: C5 -> E5 -> G5 -> C6 (held)
      const notes = [
        { f: 523.25, time: 0, dur: 0.14 },
        { f: 659.25, time: 0.14, dur: 0.14 },
        { f: 783.99, time: 0.28, dur: 0.18 },
        { f: 1046.5, time: 0.46, dur: 0.75 },
      ];

      notes.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.f, now + n.time);

        gain.gain.setValueAtTime(0.22, now + n.time);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.time + n.dur);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + n.time);
        osc.stop(now + n.time + n.dur);
      });
    } catch {
      // Silent catch
    }
  }

  /**
   * Body-on-body thud for the sumo ring. power 0..1 maps to soft..heavy.
   */
  public playThud(power = 0.5) {
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const p = Math.max(0, Math.min(1, power));
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(170 + p * 60, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.16);
      gain.gain.setValueAtTime(0.12 + p * 0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.18);
    } catch {
      // Silent catch
    }
  }
}

export const sound = new SoundEngine();
