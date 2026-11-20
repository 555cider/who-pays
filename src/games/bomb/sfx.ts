import { sound } from '../../utils/sound';

/** Delayed notes still pending, so leaving the screen cuts their tails */
const pending = new Set<ReturnType<typeof setTimeout>>();
function after(ms: number, fn: () => void) {
  const id = setTimeout(() => {
    pending.delete(id);
    fn();
  }, ms);
  pending.add(id);
}

/** Bomb-game sounds built on the shared synth (no audio files). */
export const bombSfx = {
  /** Bomb lands on a new holder; pitch and volume climb with the burnt fuse */
  bombHop(burn: number) {
    sound.playBeep(620 + burn * 900, 0.05, 'square', 0.035 + burn * 0.03);
  },
  /** 탈출권 lands on a new holder; soft pluck that drops in pitch as it slows down */
  ticketHop(burn: number) {
    sound.playPluck(0.85 - burn * 0.45, 0.05);
  },
  /** Escape "딩" */
  ding() {
    sound.playBeep(988, 0.12, 'sine', 0.09);
    after(90, () => sound.playBeep(1319, 0.28, 'sine', 0.08));
  },
  /** Lub-dub; louder as the fuse burns */
  heartbeat(burn: number) {
    const g = 0.16 + burn * 0.14;
    sound.playBeep(92, 0.11, 'triangle', g);
    after(150, () => sound.playBeep(74, 0.13, 'triangle', g * 0.8));
  },
  /** "마지막 두 명!" sting */
  duelSting() {
    sound.playBeep(330, 0.16, 'sawtooth', 0.06);
    after(170, () => sound.playBeep(311, 0.16, 'sawtooth', 0.06));
    after(340, () => sound.playBeep(294, 0.4, 'sawtooth', 0.07));
  },
  blast() {
    sound.playExplosion();
  },
  /** Final blast: a bigger, doubled explosion with a low thud */
  bigBlast() {
    sound.playExplosion();
    sound.playThud(1);
    after(120, () => sound.playExplosion());
  },
  /** Drop every delayed note (screen left) */
  cancel() {
    pending.forEach(clearTimeout);
    pending.clear();
  },
};
