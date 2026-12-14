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
  /** Bomb thrown to a new holder; pitch and volume climb with the heat */
  bombHop(burn: number) {
    sound.playBeep(620 + burn * 900, 0.05, 'square', 0.035 + burn * 0.03);
  },
  /** Lub-dub; louder as the fuse burns. It beats on to the end, so it leaves the music level alone */
  heartbeat(burn: number) {
    const g = 0.16 + burn * 0.14;
    sound.playBeep(92, 0.11, 'triangle', g, false);
    after(150, () => sound.playBeep(74, 0.13, 'triangle', g * 0.8, false));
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
