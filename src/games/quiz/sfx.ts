import { sound } from '../../utils/sound';

/** Delayed notes still pending, so leaving the quiz screen cuts their tails */
const pending = new Set<ReturnType<typeof setTimeout>>();
function after(ms: number, fn: () => void) {
  const id = setTimeout(() => {
    pending.delete(id);
    fn();
  }, ms);
  pending.add(id);
}

/** Sounds for the MC quiz games, built from the public sound helpers (they respect 음소거) */
export const quizSfx = {
  /** One 초성 tile popping in */
  pop(i: number) {
    sound.playBeep(620 + (i % 5) * 90, 0.05, 'sine', 0.05);
  },
  /** Hint stage moved on (points dropped) */
  stage() {
    sound.playBeep(740, 0.07, 'triangle', 0.06);
    after(70, () => sound.playBeep(560, 0.1, 'triangle', 0.05));
  },
  /** Last seconds of the final stage */
  tick(urgent: boolean) {
    sound.playBeep(urgent ? 1320 : 1040, 0.05, 'square', 0.035);
  },
  /** 띵동 — correct answer */
  correct() {
    sound.playBeep(1046.5, 0.18, 'sine', 0.13);
    after(170, () => sound.playBeep(784, 0.32, 'sine', 0.12));
  },
  /** 땡 — wrong answer */
  wrong() {
    sound.playBeep(196, 0.32, 'square', 0.07);
    sound.playBeep(207, 0.32, 'sawtooth', 0.04);
  },
  /** Answer shown without a winner (time over, 패스) — softer than 땡 */
  reveal() {
    sound.playBeep(523.25, 0.12, 'triangle', 0.06);
    after(110, () => sound.playBeep(392, 0.22, 'triangle', 0.05));
  },
  /** Card before a question */
  card(final: boolean) {
    if (final) {
      [523.25, 659.25, 783.99].forEach((f, i) => after(i * 90, () => sound.playBeep(f, 0.12, 'triangle', 0.08)));
    } else sound.playBeep(880, 0.06, 'triangle', 0.05);
  },
  /** 연장전 announced */
  tiebreak() {
    sound.playDangerSwap();
  },
  /** 취소 of an award */
  undo() {
    sound.playBeep(660, 0.06, 'sine', 0.05);
    after(60, () => sound.playBeep(440, 0.08, 'sine', 0.05));
  },
  /** Drop every delayed note (screen left) */
  cancel() {
    pending.forEach(clearTimeout);
    pending.clear();
  },
};
