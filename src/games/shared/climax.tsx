import React, { useEffect, useRef, useState } from 'react';
import { Camera, HeartPulse, Siren } from 'lucide-react';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { josa } from '../../utils/josa';
import { useLatest } from './hooks';
import { useTimers } from './GameShell';

/**
 * Climax kit for arrival-order games (race, marble, yut): the moment that decides the bet rank
 * gets a build-up (slow motion, spotlight, caption), a photo-finish freeze and a verdict.
 * View-only — engines are never told about it and decide every result themselves.
 */

/**
 * Which arrival (1-based) settles the bet rank `t` among `n` players.
 * The t-th arrival takes rank t, except for 꼴등: once n-1 have arrived the one left is last.
 * 0 = nothing to decide (a single player).
 */
export function decisiveArrival(n: number, t: number): number {
  if (n <= 1) return 0;
  const target = Math.min(n, Math.max(1, Math.round(t)));
  return target >= n ? n - 1 : target;
}

/** Caption shown while the deciding moment builds up, during the photo check and with the verdict */
type ClimaxStage = 'build' | 'photo' | 'verdict';

export interface ClimaxInfo {
  stage: ClimaxStage;
  title: string;
  sub?: string;
}

/** Delayed notes still pending, so leaving the screen cuts their tails */
const pending = new Set<ReturnType<typeof setTimeout>>();
function after(ms: number, fn: () => void) {
  const id = setTimeout(() => {
    pending.delete(id);
    fn();
  }, ms);
  pending.add(id);
}

export const climaxSfx = {
  /** One heartbeat (lub-dub) */
  heartbeat() {
    sound.playThud(0.55);
    after(160, () => sound.playThud(0.35));
  },
  /** Camera shutter for the photo finish */
  shutter() {
    sound.playBeep(2600, 0.03, 'square', 0.05);
    after(70, () => sound.playBeep(1700, 0.05, 'square', 0.05));
  },
  /** Rising sting when the build-up starts */
  sting() {
    [392, 523, 659, 784].forEach((f, i) => after(i * 70, () => sound.playBeep(f, 0.09, 'sawtooth', 0.045)));
  },
  /** Drop every delayed note (screen left) */
  cancel() {
    pending.forEach(clearTimeout);
    pending.clear();
  },
};

/** Where the arrival climax is: none → build (slow motion) → photo (frozen) → verdict → done */
type ArrivalStage = 'none' | 'build' | 'photo' | 'verdict' | 'done';

interface ArrivalClimaxOptions<R> {
  /** Players in the game */
  n: number;
  /** Bet rank, 1..n */
  target: number;
  idOf: (r: R) => string;
  nameOf: (r: R) => string;
  isFinished: (r: R) => boolean;
  /** Arrival order (1-based) of a finished runner */
  orderOf: (r: R) => number | undefined;
  /** How far along a runner is; larger = nearer the line */
  aheadOf: (r: R) => number;
  /** The front contender is near enough to the line to start the build-up */
  isNear: (front: R) => boolean;
  /** The runner-up was this close when the deciding runner arrived ("간발의 차") */
  isClose: (runnerUp: R) => boolean;
  /** Slow-motion time scale during the build-up */
  slowScale: { normal: number; reduced: number };
  /** How fast the time scale eases to its target (per second) */
  lerpRate: number;
  /** Slow motion eases off after this long in the build-up (ms); unset = it lasts the whole build-up */
  slowCapMs?: number;
  /** The time scale jumps back to 1 at the verdict instead of easing back */
  snapOnVerdict?: boolean;
  /** Caption sub during the photo check */
  photoSub: string;
}

/**
 * The arrival climax as one state machine, driven from a game's animation loop:
 *
 *   const c = useArrivalClimax({...});
 *   // per frame
 *   const photo = c.photoStep(ts);          // 'hold' while frozen, 'verdict' on the frame the verdict lands
 *   c.build(ts, liveRanking);               // starts / follows the build-up
 *   const dtScale = c.timeScale(ts, dt);    // slow motion
 *   for (const r of newlyFinished) c.arrive(ts, r, allRunners);   // the deciding arrival → photo
 *
 * Renders read `stage`, `caption`, `contenders`, `flashKey` and `lockedId` (the bet rank holder, set at the
 * verdict or by `lock`). Delayed climax notes are cut on unmount.
 */
export function useArrivalClimax<R>(options: ArrivalClimaxOptions<R>) {
  const opts = useLatest(options);
  const later = useTimers();
  const [stage, setStage] = useState<ArrivalStage>('none');
  const [caption, setCaption] = useState<ClimaxInfo | null>(null);
  const [contenders, setContenders] = useState<string[]>([]);
  const [flashKey, setFlashKey] = useState(0);
  const [lockedId, setLockedId] = useState('');

  useEffect(() => () => climaxSfx.cancel(), []);

  function makeController() {
    const reduce = prefersReducedMotion();
    const m = {
      stage: 'none' as ArrivalStage,
      timeScale: 1,
      frozenUntil: 0,
      nextBeat: 0,
      buildAt: 0,
      crew: [] as string[],
      pendingLock: '',
      pendingVerdict: null as ClimaxInfo | null,
      lockedId: '',
    };
    const go = (s: ArrivalStage) => {
      m.stage = s;
      setStage(s);
    };
    const lastBet = () => opts.current.target >= opts.current.n;
    const api = {
      /** The loop's current stage (a call, so checks after `arrive` see the change) */
      is(s: ArrivalStage) {
        return m.stage === s;
      },
      get lockedId() {
        return m.lockedId;
      },
      /** Contenders in the deciding moment (ids), also while the photo is checked */
      get crew() {
        return m.crew;
      },
      get decisive() {
        return decisiveArrival(opts.current.n, opts.current.target);
      },
      /** Mark the bet rank holder now (a lone runner, where nothing is decided) */
      lock(id: string) {
        m.lockedId = id;
        setLockedId(id);
      },
      /** Photo freeze: 'hold' while frozen, 'verdict' on the frame the verdict lands, else null */
      photoStep(ts: number): 'hold' | 'verdict' | null {
        if (m.stage !== 'photo') return null;
        if (ts < m.frozenUntil) return 'hold';
        go('verdict');
        setCaption(m.pendingVerdict);
        api.lock(m.pendingLock);
        sound.playBusted();
        if (opts.current.snapOnVerdict) m.timeScale = 1;
        later(() => {
          go('done');
          setCaption(null);
        }, 2200);
        return 'verdict';
      },
      /**
       * Build-up: the next arrival settles the bet rank and the front contender nears the line.
       * Contenders = whoever sits at live rank k and k+1 (k = the deciding arrival); they follow overtakes.
       * `live` = current ranking, finished runners first in arrival order.
       */
      build(ts: number, live: readonly R[]) {
        const o = opts.current;
        const decisive = api.decisive;
        if ((m.stage !== 'none' && m.stage !== 'build') || decisive <= 0) return;
        const front = live[decisive - 1];
        const chaser = live[decisive];
        if (!front || !chaser || o.isFinished(front) || (m.stage !== 'build' && !o.isNear(front))) return;
        const next = [o.idOf(front), o.idOf(chaser)];
        if (m.stage === 'none') {
          go('build');
          climaxSfx.sting();
          m.nextBeat = ts + 250;
          m.buildAt = ts;
        }
        if (next.join() !== m.crew.join()) {
          m.crew = next;
          setContenders(next);
          setCaption({
            stage: 'build',
            title: lastBet() ? '꼴등 탈출 승부!' : o.target === 1 ? '1등 결정 직전!' : `${o.target}등 결정 직전!`,
            sub: [front, chaser].map(o.nameOf).join(' vs '),
          });
        }
      },
      /** Heartbeat and the eased slow-motion factor for this frame's dt */
      timeScale(ts: number, dt: number): number {
        const o = opts.current;
        if (m.stage === 'build' && ts >= m.nextBeat) {
          climaxSfx.heartbeat();
          m.nextBeat = ts + 620;
        }
        const slow = m.stage === 'build' && (o.slowCapMs === undefined || ts - m.buildAt < o.slowCapMs);
        const want = slow ? (reduce ? o.slowScale.reduced : o.slowScale.normal) : 1;
        m.timeScale += (want - m.timeScale) * Math.min(1, dt * o.lerpRate);
        return m.timeScale;
      },
      /** A runner crossed the line; the deciding arrival freezes for the photo and the verdict is prepared */
      arrive(ts: number, r: R, all: readonly R[]) {
        const o = opts.current;
        const decisive = api.decisive;
        if (o.orderOf(r) !== decisive || (m.stage !== 'none' && m.stage !== 'build')) return;
        const rest = all.filter((x) => !o.isFinished(x)).sort((a, b) => o.aheadOf(b) - o.aheadOf(a));
        const runnerUp = all.find((x) => o.orderOf(x) === decisive + 1) ?? rest[0];
        const close = runnerUp ? o.isClose(runnerUp) : false;
        if (lastBet()) {
          // the one left behind is last, even if it crossed in this same frame
          const left = rest[0] ?? all.find((x) => o.orderOf(x) === o.n);
          m.pendingLock = left ? o.idOf(left) : '';
          m.pendingVerdict = {
            stage: 'verdict',
            title: `${left ? o.nameOf(left) : ''} 꼴등 확정!`,
            sub: `${o.nameOf(r)} ${close ? '간발의 차로 ' : ''}탈출`,
          };
        } else {
          m.pendingLock = o.idOf(r);
          const upName = runnerUp ? o.nameOf(runnerUp) : '';
          m.pendingVerdict = {
            stage: 'verdict',
            title: `${o.nameOf(r)} ${o.target}등 확정!`,
            sub: close && runnerUp ? `${upName}${josa(upName, '과', '와')} 간발의 차` : undefined,
          };
        }
        if (!m.crew.length) m.crew = [o.idOf(r), ...(runnerUp ? [o.idOf(runnerUp)] : [])];
        setContenders(m.crew);
        go('photo');
        m.frozenUntil = ts + (reduce ? 1000 : 1500);
        setCaption({ stage: 'photo', title: '사진 판독!', sub: o.photoSub });
        setFlashKey((k) => k + 1);
        climaxSfx.shutter();
      },
    };
    return api;
  }

  // one controller for the lifetime of the screen; it reads the latest options through `opts`
  const ctl = useRef<ReturnType<typeof makeController> | null>(null);
  if (!ctl.current) ctl.current = makeController();

  return { stage, caption, contenders, flashKey, lockedId, ctl: ctl.current };
}

/** Big caption pinned to the top of the play area. `data-climax` marks it for screenshots/tests. */
export const ClimaxCaption: React.FC<{ info: ClimaxInfo; className?: string }> = ({ info, className = '' }) => {
  const Icon = info.stage === 'photo' ? Camera : info.stage === 'build' ? HeartPulse : Siren;
  const tone =
    info.stage === 'verdict'
      ? 'bg-rose-600 text-white border-rose-800'
      : info.stage === 'photo'
        ? 'bg-white text-slate-900 border-slate-900'
        : 'bg-slate-900/90 text-amber-300 border-amber-400';
  return (
    <div
      className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-40 max-w-[94%] ${className}`}
      data-climax={info.stage}
      role="status"
      aria-live="assertive"
    >
      <div
        key={`${info.stage}-${info.title}`}
        className={`flex items-center gap-2 sm:gap-3 px-3 sm:px-5 py-1.5 sm:py-2.5 rounded-2xl border-2 sm:border-[3px] shadow-xl animate-pop-in ${tone}`}
      >
        <Icon
          className={`shrink-0 w-5 h-5 sm:w-8 sm:h-8 ${info.stage === 'build' ? 'animate-pulse text-rose-400' : ''}`}
          aria-hidden
        />
        <div className="min-w-0 text-left">
          <div className="text-lg sm:text-3xl font-black leading-tight break-keep">{info.title}</div>
          {info.sub && (
            <div className="text-xs sm:text-base font-bold leading-tight opacity-90 truncate">{info.sub}</div>
          )}
        </div>
      </div>
    </div>
  );
};

/** White camera flash over the play area (skipped for reduced motion) */
export const PhotoFlash: React.FC<{ fireKey: number }> = ({ fireKey }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!fireKey || prefersReducedMotion()) return;
    const anim = ref.current?.animate([{ opacity: 0.95 }, { opacity: 0 }], { duration: 520, easing: 'ease-out' });
    return () => anim?.cancel();
  }, [fireKey]);
  return <div ref={ref} className="pointer-events-none absolute inset-0 z-30 bg-white opacity-0" aria-hidden />;
};

/** Viewfinder corner brackets drawn while the photo is being checked */
export const PhotoFrame: React.FC = () => (
  <div className="pointer-events-none absolute inset-2 sm:inset-3 z-30" data-photo aria-hidden>
    {(
      [
        'left-0 top-0 border-l-4 border-t-4',
        'right-0 top-0 border-r-4 border-t-4',
        'left-0 bottom-0 border-l-4 border-b-4',
        'right-0 bottom-0 border-r-4 border-b-4',
      ] as const
    ).map((c) => (
      <span key={c} className={`absolute w-8 h-8 sm:w-12 sm:h-12 border-white/90 rounded-sm ${c}`} />
    ))}
    <span className="absolute right-3 top-3 sm:right-5 sm:top-4 flex items-center gap-1 text-[10px] sm:text-xs font-black text-white bg-rose-600 rounded px-1.5 py-0.5">
      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
      REC
    </span>
  </div>
);
