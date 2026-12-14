import { pausableTimeout } from '../../utils/pause';
import { sound } from '../../utils/sound';

/** Delayed notes still pending (they hold while the game is paused), so leaving the screen cuts their tails */
const pending = new Set<() => void>();
function after(ms: number, fn: () => void) {
  const cancel = pausableTimeout(() => {
    pending.delete(cancel);
    fn();
  }, ms);
  pending.add(cancel);
}

/** Sounds for 복불복 컵, built from the public sound helpers */
export const cupsSfx = {
  /** Cups sliding past each other */
  swish(i: number) {
    sound.playBeep(260 + (i % 3) * 70, 0.09, 'triangle', 0.035);
  },
  /** Countdown tick in the last seconds of a turn */
  tick(urgent: boolean) {
    sound.playBeep(urgent ? 1320 : 1040, 0.05, 'square', 0.035);
  },
  /** Cup lifted off the table */
  pop() {
    sound.playBeep(520, 0.05, 'sine', 0.08);
    after(45, () => sound.playBeep(860, 0.06, 'sine', 0.07));
  },
  /** Plain cup in a 꽝 round — relieved chime */
  safe() {
    sound.playBeep(660, 0.09, 'sine', 0.09);
    after(80, () => sound.playBeep(990, 0.16, 'sine', 0.08));
  },
  /** Plain cup in a 통과 round — a short "aww" */
  empty() {
    sound.playBeep(440, 0.1, 'triangle', 0.07);
    after(110, () => sound.playBeep(330, 0.18, 'triangle', 0.06));
  },
  /** 통과 cup found — bright rising arpeggio */
  golden() {
    [784, 988, 1175, 1568].forEach((f, i) => after(i * 70, () => sound.playBeep(f, 0.14, 'sine', 0.09)));
  },
  /** 꽝 — comedic descending buzzer */
  bust() {
    sound.playBeep(220, 0.22, 'sawtooth', 0.09);
    after(230, () => sound.playBeep(185, 0.22, 'sawtooth', 0.09));
    after(460, () => sound.playBeep(140, 0.5, 'sawtooth', 0.1));
    sound.playThud(0.6);
  },
  /** Drop every delayed note (screen left) */
  cancel() {
    pending.forEach((cancel) => cancel());
    pending.clear();
  },
};
