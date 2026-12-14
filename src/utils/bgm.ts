/**
 * Background music: plays a song of `bgmSongs.ts` in a loop, scheduled a
 * little ahead of the audio clock. A screen asks for its song with `startBgm`, speeds it up for the last stretch
 * with `setBgmFinal` and ends it with `stopBgm`; mute and the 음악 setting are followed by themselves, so turning
 * music back on mid-game picks the screen's song up again.
 */

import { SONGS, type BgmKind, type Song } from './bgmSongs';
import { sound } from './sound';

/** Scheduler wake-up (ms) and how far ahead of the audio clock steps are scheduled (s) */
const PUMP_MS = 25;
const AHEAD = 0.12;
/** BPM added per step in 마지막 구간: reaches the fast tempo over a few bars */
const ACCEL = 0.7;

class Loop {
  readonly kind: BgmKind;
  private song: Song;
  private ctx: AudioContext;
  private out: GainNode;
  private bpm: number;
  private step = 0;
  private next: number;
  private fin = false;
  private timer: ReturnType<typeof setInterval>;

  constructor(kind: BgmKind, ctx: AudioContext, bus: AudioNode) {
    this.kind = kind;
    this.song = SONGS[kind];
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.connect(bus);
    this.bpm = this.song.base;
    this.next = ctx.currentTime + 0.06;
    this.timer = setInterval(() => this.pump(), PUMP_MS);
  }

  private pump() {
    const { ctx, song } = this;
    // A hidden tab wakes the timer about once a second: rest instead of playing broken snatches (the game pauses too)
    if (document.hidden) return;
    // A tab that slept for a while picks up from now instead of rushing the missed steps
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.02;
    try {
      while (this.next < ctx.currentTime + AHEAD) {
        const per = song.steps ?? 16;
        const sd = 60 / this.bpm / (per / 4);
        song.step(ctx, this.out, this.step % per, Math.floor(this.step / per), this.next, sd, this.fin);
        this.next += sd;
        this.step = (this.step + 1) % (song.bars * per);
        if (this.fin && this.bpm < song.fast) this.bpm = Math.min(song.fast, this.bpm + ACCEL);
      }
    } catch {
      // A closed context: nothing more to play
      this.stop();
    }
  }

  setFinal(on: boolean) {
    if (on === this.fin) return;
    this.fin = on;
    if (!on) this.bpm = this.song.base;
  }

  stop() {
    clearInterval(this.timer);
    const o = this.out;
    try {
      o.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    } catch {
      // Context closed
    }
    // Notes already scheduled (up to a bar of pad) go silent with the output
    setTimeout(() => o.disconnect(), 500);
  }
}

/** The song the screen on display asked for, and the loop playing it (none while muted or with music off) */
let wanted: { kind: BgmKind; final: boolean } | null = null;
let playing: Loop | null = null;

function sync() {
  const bus = wanted ? sound.musicOut() : null;
  if (!wanted || !bus) {
    playing?.stop();
    playing = null;
    return;
  }
  if (playing && playing.kind !== wanted.kind) {
    playing.stop();
    playing = null;
  }
  if (!playing) playing = new Loop(wanted.kind, bus.ctx, bus.out);
  playing.setFinal(wanted.final);
}

sound.subscribe(sync);

/** Start a game's song from its first bar (also restarts it) */
export function startBgm(kind: BgmKind): void {
  playing?.stop();
  playing = null;
  wanted = { kind, final: false };
  sync();
}

/** 마지막 구간: the tempo climbs to the fast BPM over a few bars and more instruments join */
export function setBgmFinal(): void {
  if (!wanted || wanted.final) return;
  wanted.final = true;
  sync();
}

/** End the music (game decided, 경기 중단, screen left) */
export function stopBgm(): void {
  wanted = null;
  sync();
}
