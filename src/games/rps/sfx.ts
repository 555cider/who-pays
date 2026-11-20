import { sound } from '../../utils/sound';

type Later = (fn: () => void, ms: number) => void;

/** Rock-paper-scissors sounds built on the shared sound engine's public methods */
export const rpsSfx = {
  /** "가위" / "바위" — rising beeps (re-throws a little higher) */
  beat(step: 0 | 1, retry: boolean) {
    const base = retry ? 587.33 : 523.25;
    sound.playBeep(step === 0 ? base : base * 1.26, 0.09, 'triangle', 0.1);
  },
  /** 운명의 결정전 beats: a heartbeat thud under a beep that climbs with every tie */
  finaleBeat(step: 0 | 1, throwNo: number) {
    const base = 440 * Math.pow(1.12, throwNo);
    sound.playThud(0.55 + 0.1 * Math.min(4, throwNo));
    sound.playBeep(step === 0 ? base : base * 1.26, 0.14, 'triangle', 0.12);
  },
  /** "보!" — top beep plus a clack of hands */
  reveal() {
    sound.playBeep(783.99, 0.08, 'square', 0.07);
    sound.playThud(0.3);
    sound.playPluck(0.9, 0.05);
  },
  /** One "또!" blip for any number of tied pairs */
  draw(later: Later) {
    later(() => sound.playBeep(880, 0.05, 'sine', 0.09), 260);
    later(() => sound.playBeep(1174.66, 0.07, 'sine', 0.09), 340);
  },
  /** One win chime and one low lose tone per reveal, however many pairs were decided */
  decided(later: Later) {
    later(() => sound.playBeep(1046.5, 0.1, 'triangle', 0.07), 140);
    later(() => sound.playBeep(196, 0.14, 'sawtooth', 0.035), 200);
  },
  /** Somebody's rank became final */
  ranked() {
    sound.playPluck(0.6, 0.05);
  },
};
