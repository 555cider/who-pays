import { sound } from '../../utils/sound';
import { YutResult } from './engine';

/** Delayed notes still pending, so leaving the screen cuts their tails */
const pending = new Set<ReturnType<typeof setTimeout>>();
function after(ms: number, fn: () => void) {
  const id = setTimeout(() => {
    pending.delete(id);
    fn();
  }, ms);
  pending.add(id);
}

/** Yut sounds built from the public sound engine (short, so a fast game never piles them up) */
export const yutSfx = {
  /** Sticks hitting the mat: one clack per stick, slightly spread */
  clack() {
    [0, 35, 70, 110].forEach((ms, i) => after(ms, () => sound.playBeep(900 + i * 140, 0.035, 'square', 0.03)));
  },
  /** Result call: higher for bigger throws, falling tone for 백도 */
  result(r: YutResult) {
    if (r === 'backdo') {
      sound.playBeep(420, 0.12, 'triangle', 0.08);
      after(90, () => sound.playBeep(300, 0.16, 'triangle', 0.07));
      return;
    }
    const f: Record<Exclude<YutResult, 'backdo'>, number> = { do: 520, gae: 590, geol: 660, yut: 784, mo: 880 };
    sound.playBeep(f[r], 0.1, 'triangle', 0.08);
  },
  hop(i: number) {
    sound.playPluck(0.25 + Math.min(0.6, i * 0.1), 0.05);
  },
  bonus() {
    [660, 880, 1175].forEach((f, i) => after(i * 60, () => sound.playBeep(f, 0.08, 'sine', 0.07)));
  },
  capture() {
    sound.playThud(0.9);
    after(80, () => sound.playWhoosh());
  },
  arrive(first: boolean) {
    sound.playFinishLine(first);
  },
  /** Drop every delayed note (screen left) */
  cancel() {
    pending.forEach(clearTimeout);
    pending.clear();
  },
};
