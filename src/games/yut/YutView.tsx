import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Crown, HeartPulse, Redo2, Target } from 'lucide-react';
import { GameViewProps } from '../../types';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { colorOf, type Mood } from '../../data/roster';
import { groupWord } from '../../data/betItems';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { resolveTargetRank } from '../../utils/rank';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useElementSize, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { ClimaxInfo, PhotoFlash, climaxSfx } from '../shared/climax';
import { StageBoard, StageCall, StageCard, StageLayout, type StageRow, type StageTone } from '../stage/Stage';
import {
  FINISHED,
  HOME,
  MARKED_STICK,
  RESULT_LABEL,
  YutEvent,
  YutGame,
  YutPiece,
  YutResult,
  distanceToFinish,
  yutDecidingArrival,
} from './engine';
import { yutSfx } from './sfx';
import { meta } from './meta';
import {
  FLAT,
  Pt,
  SHORTCUTS,
  ZOOM_MAX,
  exitPt,
  makeView,
  pieceAt,
  project,
  shortcutOf,
  sideSlots,
  stationPt,
} from './view';
import { YutMat } from './YutMat';
import { YutStick } from './YutStick';

/** A captured piece flies back to the waiting side, and an arrived one leaps to the other, over this long (s) */
const FLY = 0.75;
/** The game holds this long on the 「마지막 승부」 card (ms) */
const BUILD_HOLD = 1300;
/** … and on the verdict (ms) */
const VERDICT_HOLD = 2100;
/** Share of the throw the sticks spend in the air; they bounce for the rest */
const TOSS = 0.84;

interface Banner {
  key: number;
  text: string;
  sub?: string;
  kind: 'bonus' | 'capture' | 'stay' | 'shortcut' | 'arrive' | 'pay';
  x: number;
  y: number;
}

interface Snapshot {
  turnId: string;
  bonusTurn: boolean;
  result?: { r: YutResult; no: number };
  ranks: Record<string, number>;
  arrived: number;
  banner?: Banner;
  /** Captured and still seeing stars, until its next turn */
  dizzy: string[];
  done: boolean;
  winner: string;
  /** bumps on every move so the standings re-sort */
  v: number;
}

/** Big word for 도·개·걸·윷·모·백도 */
const RESULT_COLOR: Record<YutResult, string> = {
  backdo: '#8FD3FF',
  do: '#FFFFFF',
  gae: '#FFFFFF',
  geol: '#FFD76A',
  yut: '#FF8A5C',
  mo: '#FFD21F',
};
const BANNER_TONE: Record<Banner['kind'], string> = {
  capture: 'bg-rose-600 border-rose-200 text-white text-2xl sm:text-4xl',
  bonus: 'bg-amber-400 border-amber-100 text-amber-950 text-xl sm:text-3xl',
  shortcut: 'bg-amber-300 border-white text-amber-950 text-lg sm:text-2xl',
  arrive: 'bg-emerald-600 border-emerald-200 text-white text-2xl sm:text-4xl',
  pay: 'bg-rose-600 border-rose-200 text-white text-2xl sm:text-4xl',
  stay: 'bg-slate-800 border-slate-300 text-white text-lg sm:text-2xl',
};

/** Sticker that pops at a spot on the field, then fades (keyed, so each event replays it) */
const Pop: React.FC<{ b: Banner }> = ({ b }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduce = prefersReducedMotion();
    const anim = ref.current?.animate(
      reduce
        ? [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: 'translate(-50%, -50%) scale(0.4) rotate(-14deg)' },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(1.2) rotate(-5deg)', offset: 0.16 },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(1) rotate(-5deg)', offset: 0.75 },
            { opacity: 0, transform: 'translate(-50%, -70%) scale(1) rotate(-5deg)' },
          ],
      { duration: b.kind === 'arrive' || b.kind === 'pay' ? 1500 : 1100, easing: 'ease-out', fill: 'forwards' },
    );
    return () => anim?.cancel();
  }, [b.kind]);
  return (
    <div
      ref={ref}
      className={`absolute z-40 pointer-events-none px-3 py-1 rounded-xl border-[3px] font-black text-center whitespace-nowrap leading-tight ${BANNER_TONE[b.kind]}`}
      style={{ left: b.x, top: b.y, transform: 'translate(-50%, -50%)', opacity: 0 }}
      aria-hidden
    >
      {b.text}
      {b.sub && <div className="text-xs sm:text-sm font-bold">{b.sub}</div>}
    </div>
  );
};

/** The thrown result, as tall as a character: it leaps off the sticks; 윷 and 모 come with rays behind */
const ResultWord: React.FC<{ r: YutResult; size: number }> = ({ r, size }) => {
  const ref = useRef<HTMLDivElement>(null);
  const great = r === 'yut' || r === 'mo';
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const anim = ref.current?.animate(
      [
        { opacity: 0, transform: `translate(-50%, ${size * 0.35}px) scale(0.3)` },
        { opacity: 1, transform: `translate(-50%, -58%) scale(${great ? 1.35 : 1.18})`, offset: 0.55 },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
      ],
      { duration: great ? 380 : 260, easing: 'ease-out', fill: 'both' },
    );
    return () => anim?.cancel();
  }, [great, size]);
  const text = RESULT_LABEL[r];
  return (
    <div ref={ref} className="absolute left-0 top-0" style={{ transform: 'translate(-50%, -50%)' }} aria-hidden>
      {great && (
        <svg
          viewBox="-100 -100 200 200"
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ width: size * 2.7, height: size * 1.9 }}
          preserveAspectRatio="none"
        >
          {Array.from({ length: 16 }, (_, i) => {
            const a = (i / 16) * Math.PI * 2;
            const ray = (d: number, k: number) => `${Math.cos(a + d) * k} ${Math.sin(a + d) * k}`;
            return (
              <path
                key={i}
                d={`M0 0 L${ray(-0.11, i % 2 ? 78 : 98)} L${ray(0.11, i % 2 ? 78 : 98)} Z`}
                fill={r === 'mo' ? '#FFD84D' : '#FF9A5C'}
                opacity={0.75}
              />
            );
          })}
        </svg>
      )}
      <svg
        viewBox="0 0 100 100"
        className="block overflow-visible"
        style={{ width: size * text.length, height: size }}
        preserveAspectRatio="xMidYMid meet"
      >
        {['outline', 'face'].map((layer) => (
          <text
            key={layer}
            x="50"
            y="53"
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="100"
            fontWeight={900}
            fill={RESULT_COLOR[r]}
            stroke={layer === 'outline' ? '#24102E' : 'none'}
            strokeWidth="18"
            strokeLinejoin="round"
          >
            {text}
          </text>
        ))}
      </svg>
    </div>
  );
};

type PieceEls = Partial<Record<'wrap' | 'shadow' | 'body' | 'name', HTMLElement | null>>;

/** Writes a style only when it changed: most pieces stand still on most frames */
function put(el: HTMLElement | SVGElement | null | undefined, key: 'transform' | 'opacity' | 'zIndex', value: string) {
  if (!el) return;
  const memo = el as unknown as { yut?: Record<string, string> };
  memo.yut ??= {};
  if (memo.yut[key] === value) return;
  memo.yut[key] = value;
  el.style[key] = value;
}

const mix = (a: Pt, b: Pt, t: number): Pt => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  s: a.s + (b.s - a.s) * t,
});

/** Steady scatter of the sticks of one throw */
const jitter = (no: number, i: number) => {
  const v = Math.sin(no * 91.7 + i * 47.3) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
};

export const YutView: React.FC<GameViewProps> = ({ participants, targetRank, targetCount, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);
  const { nameOf } = usePlayers(participants);

  const n = participants.length;
  const target = resolveTargetRank(targetRank, n);
  const betCount = Math.max(1, Math.min(targetCount, n - target + 1));
  const inBet = (rank: number | undefined) => rank !== undefined && rank >= target && rank < target + betCount;
  const betWord = groupWord(target, betCount, n);

  const gameRef = useRef<YutGame | null>(null);
  // The race ends once all but the 당첨 인원 have arrived
  if (!gameRef.current) gameRef.current = new YutGame(participants, undefined, betCount);
  const game = gameRef.current;

  const [live, setLive] = useState('');
  const [snap, setSnap] = useState<Snapshot>(() => ({
    turnId: game.currentPiece?.participant.id ?? '',
    bonusTurn: false,
    ranks: {},
    arrived: 0,
    dizzy: [],
    done: false,
    winner: '',
    v: 0,
  }));
  const [elapsed, setElapsed] = useState(0);
  const [lockedIds, setLockedIds] = useState<string[]>([]);
  const [contenders, setContenders] = useState<string[]>([]);
  const [caption, setCaption] = useState<ClimaxInfo | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const [slow, setSlow] = useState(false);

  const fieldRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(fieldRef, { w: 868, h: 590 });
  /** Geometry of this field size: the projection, and the standing room at both sides */
  const scene = useMemo(() => {
    const view = makeView(size.w, size.h, n);
    return { view, home: sideSlots(view, n, 1), goal: sideSlots(view, n, -1) };
  }, [size.w, size.h, n]);
  const sceneRef = useLatest(scene);
  const { view } = scene;

  const shakeRef = useRef<HTMLDivElement>(null);
  const matRef = useRef<HTMLDivElement>(null);
  const throwRef = useRef<HTMLDivElement>(null);
  const throwShadowRef = useRef<HTMLDivElement>(null);
  const wordRef = useRef<HTMLDivElement>(null);
  const stickRefs = useRef<(HTMLDivElement | null)[]>([]);
  const routeEls = useRef<(SVGGElement | null)[]>([]);
  const routeRef = useCallback((i: number, el: SVGGElement | null) => {
    routeEls.current[i] = el;
  }, []);
  const pieceEls = useRef(new Map<string, PieceEls>()).current;
  const setPieceEl = (id: string, key: keyof PieceEls) => (el: HTMLElement | null) => {
    const els = pieceEls.get(id) ?? {};
    els[key] = el;
    pieceEls.set(id, els);
  };

  /** Per-frame step and draw, built once by the layout effect below (they share its closure state) */
  const frameRef = useRef<(dt: number, ts: number) => void>(() => {});
  const drawRef = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    const g = gameRef.current!;
    const reduce = prefersReducedMotion();
    let lastUi = 0;
    let done = false;
    let locked = false;
    let key = 0;
    let dirty = false;
    // climax: the arrival that settles the bet rank
    const decisive = yutDecidingArrival(g.order.length, target, betCount);
    const lastBet = target + betCount - 1 >= g.order.length;
    let st: 'none' | 'build' | 'verdict' = 'none';
    let crew: string[] = [];
    /** Frame timestamp (ms) until which the game holds on the climax card */
    let holdUntil = 0;
    let verdictShown = false;
    /** The build-up card has been shown */
    let announced = false;
    /** Someone in the deciding race can arrive with one throw → slow the sticks down */
    let inReach = false;
    /** View clock (s): runs through the holds and after the end, so every flight lands */
    let clock = 0;
    /** Pieces in the air off the board: captured ones going home, arrived ones leaving */
    const flights = new Map<string, { from: Pt; at: number; spin: number }>();
    /** Who the camera closes in on; `toss` keeps the sticks and the finish corner in the picture */
    let shot: { ids: string[]; toss: boolean } | null = null;
    /** Camera: screen = field × z + (x, y) */
    const cam = { x: 0, y: 0, z: 1 };

    const who = nameOf;
    const pieceById = (id: string) => g.pieces.find((p) => p.participant.id === id)!;
    /** Where a piece stands when it is not moving */
    const spotOf = (pc: YutPiece): Pt => {
      const { view, home, goal } = sceneRef.current;
      if (pc.pos === FINISHED) return goal[(pc.arriveNo ?? 1) - 1];
      return stationPt(view, pc.pos, home[pc.order]);
    };
    /** A sticker by whoever stands at `p`: over the head in the middle of the field, else on the side of the middle */
    const beside = (p: Pt) => {
      const { view } = sceneRef.current;
      const off = p.x - view.w / 2;
      const side = Math.abs(off) > view.w * 0.2 ? Math.sign(off) : 0;
      const x = p.x * cam.z + cam.x - side * view.w * 0.21;
      const y = (p.y - pieceAt(view, p.s) * (side ? 0.5 : 1.15)) * cam.z + cam.y;
      return {
        x: Math.min(view.w * 0.84, Math.max(view.w * 0.16, x)),
        y: Math.min(view.h * 0.8, Math.max(view.h * 0.2, y)),
      };
    };
    /** Pieces that one good throw can bring home, nearest first */
    const nearGoal = () =>
      g.order
        .filter((p) => p.rank === undefined && p.pos !== HOME && distanceToFinish(p.pos) <= 5)
        .sort((a, b) => distanceToFinish(a.pos) - distanceToFinish(b.pos))
        .map((p) => p.participant.id);

    /** Whose turn comes after this one, unless the thrower earns another throw */
    const nextUp = () => {
      const { order, turn } = g;
      for (let k = 1; k < order.length; k++) {
        const pc = order[(turn + k) % order.length];
        if (pc.rank === undefined) return [pc.participant.id];
      }
      return [];
    };
    /**
     * Deciding race: `close` = on the thrower alone, else on everyone in it plus the thrower and whoever throws next.
     * The next one comes into the picture a turn early, so every turn starts with its piece on screen.
     */
    const aim = (close: boolean) => {
      const thrower = g.currentPiece?.participant.id;
      const now = thrower ? [thrower] : [];
      shot = { ids: close ? now : [...new Set([...crew, ...now, ...nextUp()])], toss: true };
    };
    /** Nobody is in reach any more: back to the whole board until someone is */
    const release = () => {
      st = 'none';
      crew = [];
      shot = null;
      inReach = false;
      setSlow(false);
      setContenders([]);
    };

    const checkBuild = (ts: number) => {
      // a piece on the move only passes by: judge where it stops
      if (st !== 'none' || decisive === 0 || g.arrived !== decisive - 1 || g.done || g.phase === 'move') return;
      const board = g.order.filter((p) => p.rank === undefined);
      if (board.length < 2) return;
      const near = nearGoal();
      if (lastBet && board.length === betCount + 1 && (g.order.length > 2 || near.length > 0)) {
        crew = board.map((p) => p.participant.id);
      } else if (!lastBet && near.length > 0) {
        crew = near.slice(0, 3);
      } else return;
      st = 'build';
      const thrower = g.currentPiece?.participant.id ?? '';
      inReach = g.phase === 'throw' && crew.includes(thrower) && near.includes(thrower);
      setSlow(inReach);
      setContenders(crew);
      aim(inReach);
      // the card and its hold come once, however often the race opens up again
      if (announced) return;
      announced = true;
      const names = crew.map(who);
      setCaption({
        stage: 'build',
        title: lastBet ? '마지막 승부!' : `${betWord} 결정 임박!`,
        sub: names.length > 1 ? names.join(' vs ') : `${names[0]} 도착 사정권`,
      });
      climaxSfx.sting();
      const hold = BUILD_HOLD / (fastRef.current ? 2 : 1);
      holdUntil = ts + hold;
      later(() => setCaption((c) => (c?.stage === 'build' ? null : c)), hold);
    };

    const lock = (ids: string[]) => {
      if (locked || !ids.length) return;
      locked = true;
      setLockedIds(ids);
      later(() => sound.playBusted(), 350);
    };
    const betPieces = () => g.order.filter((p) => inBet(p.rank)).sort((a, b) => a.rank! - b.rank!);

    const shake = () => {
      const el = shakeRef.current;
      if (!el || reduce) return;
      el.classList.remove('animate-shake');
      void el.offsetWidth;
      el.classList.add('animate-shake');
    };
    const stick = (at: { x: number; y: number }, kind: Banner['kind'], text: string, sub?: string) => {
      const banner: Banner = { key: ++key, kind, text, sub, ...at };
      setSnap((s) => ({ ...s, banner }));
    };

    const handle = (e: YutEvent, ts: number) => {
      if (e.type === 'turn') {
        if (st === 'build') {
          const near = nearGoal();
          if (!lastBet && near.length === 0) {
            release();
          } else {
            const next = lastBet ? crew : near.slice(0, 3);
            if (next.join() !== crew.join()) {
              crew = next;
              setContenders(crew);
            }
            // only the throw that can settle the bet rank is slowed down
            inReach = crew.includes(e.id) && near.includes(e.id);
            setSlow(inReach);
            aim(inReach);
            if (inReach) climaxSfx.heartbeat();
          }
        }
        setSnap((s) => ({
          ...s,
          turnId: e.id,
          bonusTurn: e.bonus,
          result: undefined,
          dizzy: s.dizzy.filter((id) => id !== e.id),
        }));
      } else if (e.type === 'throw') {
        yutSfx.clack();
        later(() => yutSfx.result(e.result), 60);
        // stays on a thrower who makes it, else opens up for the next turn
        if (st === 'build') aim(inReach && e.steps >= distanceToFinish(pieceById(e.id).pos));
        setSnap((s) => ({ ...s, result: { r: e.result, no: e.no } }));
        setLive(`${who(g.currentPiece?.participant.id ?? '')} ${RESULT_LABEL[e.result]}`);
      } else if (e.type === 'stay') {
        stick(beside(spotOf(pieceById(e.id))), 'stay', '제자리', '출발 전이라 움직이지 않음');
      } else if (e.type === 'hop') {
        if (e.station !== FINISHED) yutSfx.hop(e.index);
        if (e.index === e.total - 1 && SHORTCUTS.some((route) => route[0] === e.station))
          stick(beside(spotOf(pieceById(e.id))), 'shortcut', '지름길!');
        dirty = true;
      } else if (e.type === 'capture') {
        yutSfx.capture();
        shake();
        const victim = pieceById(e.victim);
        const { view, home } = sceneRef.current;
        const from = stationPt(view, e.station, home[0]);
        flights.set(e.victim, { from, at: clock, spin: -900 });
        setLive(`${who(e.by)}이(가) ${victim.participant.name}을(를) 잡음`);
        stick(beside(from), 'capture', '잡았다!', `${victim.participant.name} 출발점으로`);
        setSnap((s) => ({ ...s, dizzy: [...s.dizzy, e.victim], v: s.v + 1 }));
      } else if (e.type === 'bonus') {
        if (e.reason === 'capture') {
          later(() => yutSfx.bonus(), 250);
        } else {
          yutSfx.bonus();
          // a capture on the same landing keeps its sticker
          if (!g.order.some((p) => p.knockAt === g.elapsed))
            stick(beside(spotOf(pieceById(e.id))), 'bonus', '한 번 더!');
        }
      } else if (e.type === 'arrive') {
        yutSfx.arrive(e.rank === 1);
        const { view } = sceneRef.current;
        flights.set(e.id, { from: exitPt(view), at: clock, spin: -360 });
        if (e.arriveNo !== decisive || verdictShown)
          stick(beside(project(view, 0.86, 0.9)), inBet(e.rank) ? 'pay' : 'arrive', `${e.rank}등 도착`);
        else if (n > 1) {
          verdictShown = true;
          st = 'verdict';
          inReach = false;
          setSlow(false);
          const hit = betPieces();
          const ids = hit.length ? hit.map((p) => p.participant.id) : [e.id];
          const names = ids.map(who).join('·');
          setContenders(ids);
          shot = { ids, toss: false };
          setCaption(
            lastBet && hit.length
              ? { stage: 'verdict', title: `${names} ${betWord} 확정!`, sub: `${who(e.id)} 도착 · 탈출` }
              : {
                  stage: 'verdict',
                  title: `${names} ${betWord} 확정!`,
                  sub:
                    betCount > 1
                      ? `${who(e.id)} ${e.arriveNo}번째 도착`
                      : target === 1
                        ? `${n}명 중 가장 먼저 도착`
                        : `${e.arriveNo}번째 도착`,
                },
          );
          setFlashKey((k) => k + 1);
          shake();
          lock(ids);
          holdUntil = ts + VERDICT_HOLD;
          if (!lastBet) {
            // the camera is back before the next turn starts
            later(() => {
              if (!done) shot = null;
            }, VERDICT_HOLD - 700);
            later(() => {
              if (done) return;
              setCaption(null);
              setContenders([]);
            }, VERDICT_HOLD);
          }
        }
        setLive(`${who(e.id)} ${e.rank}등 도착`);
        if (betCount === 1 && e.rank === target) lock([e.id]);
        setSnap((s) => ({
          ...s,
          ranks: { ...s.ranks, [e.id]: e.rank },
          arrived: e.arriveNo,
          turnId: '',
          result: undefined,
          v: s.v + 1,
        }));
      } else if (e.type === 'finish') {
        done = true;
        inReach = false;
        setSlow(false);
        const ranks: Record<string, number> = {};
        for (const p of g.pieces) if (p.rank !== undefined) ranks[p.participant.id] = p.rank;
        const ids = betPieces().map((p) => p.participant.id);
        lock(ids);
        // the payers take the last picture, also when they were settled long ago or by the throw cap
        shot = { ids, toss: false };
        setContenders(ids);
        const names = ids.map(who).join('·');
        const byCap = e.timeout && !verdictShown;
        setCaption((c) => {
          if (c?.stage === 'verdict') return c;
          if (n === 1) return { stage: 'verdict', title: names, sub: '혼자 출전' };
          return {
            stage: 'verdict',
            title: `${names} ${betWord} 확정!`,
            sub: byCap ? '던지기 한도 · 남은 칸이 적은 순 판정' : undefined,
          };
        });
        setSnap((s) => ({
          ...s,
          ranks,
          arrived: g.arrived,
          done: true,
          winner: e.winner,
          turnId: '',
          result: undefined,
          v: s.v + 1,
        }));
        later(() => celebrate({ particles: 90, originY: 0.6, spread: 80 }), verdictShown ? 1400 : 500);
        later(() => onFinishRef.current(g.results()), verdictShown ? 3200 : 2000);
      }
    };

    frameRef.current = (dt: number, ts: number) => {
      let viewDt = dt;
      if (startedRef.current) {
        const speed = fastRef.current ? 2 : 1;
        viewDt = dt * speed;
        if (!done && ts >= holdUntil) {
          // deciding throws: sticks tumble and land slower, moves a little slower
          const slowBy = inReach ? (g.phase === 'throw' || g.phase === 'reveal' ? 0.4 : 0.7) : 1;
          viewDt *= slowBy;
          for (const e of g.update(dt * slowBy * speed)) handle(e, ts);
          checkBuild(ts);
        }
        if (ts - lastUi > 100) {
          lastUi = ts;
          setElapsed(g.elapsed);
          if (dirty) {
            dirty = false;
            setSnap((s) => ({ ...s, v: s.v + 1 }));
          }
        }
      }
      draw(viewDt, dt * (fastRef.current ? 2 : 1));
    };

    /** Eases the camera toward the current shot (`jump`: there at once): everyone in it, as large as fits */
    const moveCamera = (dt: number, jump: boolean) => {
      const { view } = sceneRef.current;
      let [x, y, z] = [0, 0, 1];
      if (shot && !reduce) {
        let [l, r, t, b] = [Infinity, -Infinity, Infinity, -Infinity];
        const take = (p: Pt, half: number, up: number, down: number) => {
          l = Math.min(l, p.x - half);
          r = Math.max(r, p.x + half);
          t = Math.min(t, p.y - up);
          b = Math.max(b, p.y + down);
        };
        for (const id of shot.ids) {
          const p = spotOf(pieceById(id));
          const tall = pieceAt(view, p.s);
          take(p, tall * 0.6, tall * 1.2, tall * 0.4);
        }
        if (shot.toss) {
          take(view.sticks, view.stick * 0.8, view.stick * 0.6, view.stick * 0.5);
          take(stationPt(view, 0, view.sticks), view.piece * 0.6, 0, view.piece * 0.4);
        }
        z = Math.min(
          ZOOM_MAX,
          Math.max(1, Math.min((view.w * 0.94) / (r - l), (view.h * (shot.toss ? 0.82 : 0.6)) / (b - t))),
        );
        // never past the field's sides: the picture stays full
        x = Math.min(0, Math.max(view.w * (1 - z), view.w / 2 - ((l + r) / 2) * z));
        // the verdict card takes the bottom
        y = view.h * (shot.toss ? 0.54 : 0.4) - ((t + b) / 2) * z;
        // everyone in the shot stays between the field's top and bottom
        y = Math.max(-t * z, Math.min(view.h - b * z, y));
      }
      const k = jump ? 1 : 1 - Math.exp(-dt * 6.5);
      cam.x += (x - cam.x) * k;
      cam.y += (y - cam.y) * k;
      cam.z += (z - cam.z) * k;
      if (Math.abs(z - cam.z) < 0.001 && Math.abs(x - cam.x) < 0.2 && Math.abs(y - cam.y) < 0.2)
        Object.assign(cam, { x, y, z });
    };

    const drawPieces = () => {
      const { view, home } = sceneRef.current;
      const isLive = startedRef.current && !g.done;
      const mover = isLive ? g.currentPiece : undefined;
      const half = (view.piece * ZOOM_MAX) / 2;
      for (const pc of g.order) {
        const id = pc.participant.id;
        const els = pieceEls.get(id);
        if (!els) continue;
        const rest = spotOf(pc);
        let p = rest;
        let lift = 0;
        let spin = 0;
        let stretch = 0;
        let above = 0;
        let flying = false;
        const flight = flights.get(id);
        const flown = flight ? (clock - flight.at) / FLY : 1;
        if (pc === mover && g.phase === 'move') {
          const from = stationPt(view, g.hopIdx === 0 ? g.moveFrom : g.path[g.hopIdx - 1], home[pc.order]);
          const to = stationPt(view, g.path[g.hopIdx], home[pc.order]);
          const t = g.phaseP;
          p = mix(from, to, reduce ? (t < 0.5 ? 0 : 1) : t);
          if (!reduce) {
            const arc = Math.sin(Math.PI * t);
            lift = arc * Math.max(view.piece * 0.42, Math.hypot(to.x - from.x, to.y - from.y) * 0.4);
            stretch = arc * 0.16 - 0.08;
          }
          above = 8;
        } else if (flight && flown < 1) {
          // out of the picture and back: up toward the camera, spinning
          const t = Math.max(0, flown);
          p = mix(flight.from, rest, reduce ? 1 : t);
          if (!reduce) {
            const arc = Math.sin(Math.PI * t);
            // as high as the field's top allows
            const room = (flight.from.y + rest.y) / 2 - view.piece * 1.2;
            lift = arc * Math.min(view.h * 0.34, Math.max(view.piece * 0.3, room));
            spin = t * flight.spin;
            p = { ...p, s: p.s + arc * 0.5 };
          }
          flying = true;
        } else {
          if (flight) flights.delete(id);
          // the thrower hops on the spot
          if (pc === mover && g.phase === 'throw' && !reduce) lift = Math.abs(Math.sin(clock * 11)) * view.piece * 0.12;
        }
        const k = (pieceAt(view, p.s) / view.piece) * cam.z * (pc === mover ? 1.12 : 1);
        const dim = st === 'build' && shot && pc.rank === undefined && pc !== mover && !crew.includes(id);
        put(els.wrap, 'transform', `translate(${p.x * cam.z + cam.x}px, ${p.y * cam.z + cam.y}px)`);
        put(els.wrap, 'zIndex', String(flying ? 38 : 10 + Math.round((p.y / view.h) * 20) + above));
        put(els.wrap, 'opacity', dim ? '0.4' : '1');
        put(els.shadow, 'transform', `scale(${k * (1 - Math.min(0.5, lift / view.h))})`);
        const turned = spin ? ` translateY(${-half}px) rotate(${spin}deg) translateY(${half}px)` : '';
        put(
          els.body,
          'transform',
          `translateY(${-lift * cam.z}px) scale(${k / ZOOM_MAX})${turned} scale(${1 - stretch * 0.6}, ${1 + stretch})`,
        );
        // nothing is left on the ground under a piece flying off
        put(els.shadow, 'opacity', flying ? '0' : above ? '0.5' : '1');
        const px = p.x * cam.z + cam.x;
        const py = p.y * cam.z + cam.y;
        const cut = cam.z > 1.02 && (px < view.w * 0.06 || px > view.w * 0.94 || py < 0 || py > view.h);
        // a crowd beside the mat would be all name tags: there only the thrower keeps one
        const packed = g.order.length > 12 && pc.pos < 0 && pc !== mover;
        put(els.name, 'opacity', flying || cut || packed ? '0' : '1');
        put(els.name, 'transform', `translate(-50%, ${view.piece * 0.36 * FLAT * k}px)`);
      }
      // shortcuts light up for the piece on turn
      const at = mover ? (g.phase === 'move' ? g.moveFrom : mover.pos) : HOME;
      const lit = shortcutOf(at);
      routeEls.current.forEach((el, i) => put(el, 'opacity', i === lit ? '1' : '0'));
    };

    /** Sticks: tossed up spinning toward the camera, then flat on the mat showing their faces */
    const drawSticks = () => {
      const { view } = sceneRef.current;
      const isLive = startedRef.current;
      const cur = g.current;
      const throwing = isLive && !g.done && g.phase === 'throw';
      const t = throwing ? Math.min(1, g.phaseP / TOSS) : 1;
      const air = throwing && !reduce ? Math.sin(Math.PI * t) : 0;
      const bounce = throwing && !reduce && t === 1 ? Math.sin(((g.phaseP - TOSS) / (1 - TOSS)) * Math.PI) : 0;
      const world = `translate(${view.sticks.x * cam.z + cam.x}px, ${view.sticks.y * cam.z + cam.y}px) scale(${cam.z})`;
      put(throwRef.current, 'transform', world);
      put(throwRef.current, 'zIndex', throwing ? '39' : '5');
      put(wordRef.current, 'transform', world);
      put(throwShadowRef.current, 'transform', `scale(${0.45 + 0.55 * t - air * 0.15})`);
      put(throwShadowRef.current, 'opacity', String(air));
      const L = view.stick;
      const no = cur?.no ?? 0;
      for (let i = 0; i < 4; i++) {
        const el = stickRefs.current[i];
        if (!el) continue;
        let flat = isLive && cur ? cur.sticks[i] : false;
        let turn = 1;
        let rot = jitter(no, i) * 13;
        const spread = reduce ? 1 : 0.35 + 0.65 * t;
        const x = ((i - 1.5) * 0.37 + jitter(no, i + 10) * 0.05) * L * spread;
        let y = jitter(no, i + 20) * L * 0.09;
        if (throwing && !reduce) {
          const c = Math.cos((1 - t) * Math.PI * (4 + (i % 2)));
          if (c < 0) flat = !flat;
          turn = Math.max(0.28, Math.abs(c));
          rot += (1 - t) * (i % 2 ? 290 : -250);
          y -= air * view.h * (0.36 + i * 0.03) + bounce * L * 0.1;
        }
        el.dataset.flat = flat ? '1' : '0';
        const s = 1 + air * 0.35;
        put(el, 'transform', `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${turn * s}, ${s * 0.94})`);
        put(el, 'opacity', throwing && reduce ? '0.35' : '1');
      }
    };

    /** `viewDt` moves the flights, `dt` the camera; `jump` puts the camera in place at once (the field resized) */
    const draw = (viewDt: number, dt: number, jump = false) => {
      clock += viewDt;
      moveCamera(dt, jump);
      put(matRef.current, 'transform', `translate(${cam.x}px, ${cam.y}px) scale(${cam.z / ZOOM_MAX})`);
      drawPieces();
      drawSticks();
    };
    drawRef.current = () => draw(0, 0, true);

    // leaving the screen cuts the tails of delayed stick and bonus notes
    return () => {
      yutSfx.cancel();
      climaxSfx.cancel();
    };
    // game/targetRank are fixed for the lifetime of this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // everything gets its place before the first paint, and again whenever the field resizes
  useLayoutEffect(() => drawRef.current(), [scene]);
  // the loop also draws before GO (pieces waiting, sticks at rest)
  useGameLoop((dt, ts) => frameRef.current(dt, ts), true);

  // ---- derived UI ----
  const onBoard = game.order.filter((p) => snap.ranks[p.participant.id] === undefined);
  const distOf = (p: YutPiece) => distanceToFinish(p.pos);
  const byDist = [...onBoard].sort((a, b) => distOf(a) - distOf(b) || a.order - b.order);
  // a favourite is named only when it stands alone at the front / back
  const leader = byDist.length > 1 && distOf(byDist[0]) < distOf(byDist[1]) ? byDist[0] : undefined;
  const trailer =
    byDist.length > 1 && distOf(byDist[byDist.length - 1]) > distOf(byDist[byDist.length - 2])
      ? byDist[byDist.length - 1]
      : undefined;

  let danger: React.ReactNode = null;
  if (lockedIds.length) {
    danger = <DangerPill locked label="당첨 확정:" name={lockedIds.map(nameOf).join('·')} />;
  } else if (started && n > 1 && !snap.done) {
    const isLast = target + betCount - 1 >= n;
    // arrivals still needed before the target ranks are known
    const need = yutDecidingArrival(n, target, betCount) - snap.arrived;
    if (need === 1 && betCount > 1) {
      danger = <DangerPill locked={false} pulse label={`${betWord} 확정 임박`} name="" />;
    } else if (need === 1) {
      const fav = isLast ? trailer : leader;
      danger = (
        <DangerPill
          locked={false}
          pulse
          label={isLast ? `꼴등 확정 임박${fav ? ' · 유력' : ''}` : `다음 도착이 ${target}등${fav ? ' · 유력' : ''}`}
          name={fav?.participant.name ?? ''}
        />
      );
    } else if (need > 1) {
      danger = (
        <div className="stage-chip">
          {betCount > 1 ? betWord : `${target}등`} 결정까지 도착 {need}명
          {isLast && betCount === 1 && trailer && (
            <span className="text-rose-300">· 꼴등 유력 {trailer.participant.name}</span>
          )}
        </div>
      );
    }
  }

  const isLocked = (id: string) => lockedIds.includes(id);
  const building = contenders.length > 0 && !lockedIds.length;
  const turnId = snap.done ? '' : snap.turnId;

  // live ranking: arrived by rank, then on the board by distance left
  const rows = [...game.order].sort((a, b) => {
    const ra = snap.ranks[a.participant.id];
    const rb = snap.ranks[b.participant.id];
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return distOf(a) - distOf(b) || a.order - b.order;
  });
  const boardRows: StageRow[] = rows.map((p) => {
    const id = p.participant.id;
    const rank = snap.ranks[id];
    const arrived = rank !== undefined && !p.leftover && !p.judged;
    let tone: StageTone = 'idle';
    if (isLocked(id)) tone = 'pay';
    else if (arrived) tone = 'safe';
    else if (turnId === id || (building && contenders.includes(id))) tone = 'turn';
    return {
      participant: p.participant,
      rank: rank && `${rank}등`,
      status: arrived ? '도착' : p.pos === HOME ? '대기' : `${distOf(p)}칸`,
      tone,
    };
  });

  const moodOf = (id: string): Mood => {
    if (isLocked(id)) return 'sweat';
    if (snap.dizzy.includes(id)) return 'dizzy';
    if (snap.ranks[id] !== undefined || turnId === id) return 'happy';
    if (building && contenders.includes(id)) return 'shock';
    return 'normal';
  };

  /** Pieces are laid out at the camera's closest and scaled down */
  const body = view.piece * ZOOM_MAX;
  const disc = body * 0.72;
  const shadow = view.piece * 0.92;
  const word = Math.min(view.h * 0.25, view.w * 0.24);
  const CaptionIcon = caption?.stage === 'build' ? HeartPulse : target === 1 ? Crown : Target;

  return (
    <GameShell
      game={meta}
      mood={caption?.stage === 'verdict' || snap.done ? 'win' : building ? 'final' : 'calm'}
      count={count}
      goText="윷 던지기!"
      elapsed={elapsed}
      remaining={{ left: snap.arrived, total: n, label: '도착' }}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        slow &&
        !snap.done && (
          <span className="stage-chip" data-tone="final">
            슬로모션
          </span>
        )
      }
      danger={danger}
    >
      <StageLayout
        phoneHeight="min(100vw, 56dvh)"
        board={
          // over the mat, which slides under the standings when the camera closes in
          <div className="relative z-10 grid min-h-0">
            <StageBoard rows={boardRows} />
          </div>
        }
      >
        {/* isolated: whatever the camera pushes out of the field passes under the HUD and the standings */}
        <div ref={shakeRef} className="absolute inset-0 isolate">
          <div ref={fieldRef} className="absolute inset-0">
            <div
              ref={matRef}
              className="absolute left-0 top-0 origin-top-left will-change-transform"
              style={{ width: view.w * ZOOM_MAX, height: view.h * ZOOM_MAX }}
            >
              <YutMat view={view} routeRef={routeRef} />
            </div>

            {/* the thrown result, behind the pieces so it never hides one */}
            <div ref={wordRef} className="absolute left-0 top-0 w-0 h-0 z-[5] pointer-events-none">
              {snap.result && (
                <div className="absolute left-0" style={{ top: -(view.stick + word) * 0.56 }}>
                  <ResultWord key={snap.result.no} r={snap.result.r} size={word} />
                </div>
              )}
            </div>
            <div ref={throwRef} className="absolute left-0 top-0 w-0 h-0 pointer-events-none" aria-hidden>
              <div
                ref={throwShadowRef}
                className="absolute rounded-full bg-black/25"
                style={{
                  left: -view.stick * 0.9,
                  top: -view.stick * 0.36,
                  width: view.stick * 1.8,
                  height: view.stick * 0.9,
                }}
              />
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  ref={(el) => {
                    stickRefs.current[i] = el;
                  }}
                  data-flat="0"
                  className="group absolute will-change-transform"
                  style={{
                    left: -view.stick * 0.135,
                    top: -view.stick / 2,
                    width: view.stick * 0.27,
                    height: view.stick,
                  }}
                >
                  <YutStick marked={i === MARKED_STICK} />
                </div>
              ))}
            </div>

            {/* pieces: a disc in the member's color, the snack standing on it (placed per frame) */}
            {game.order.map((pc) => {
              const { participant } = pc;
              const { id } = participant;
              const isTurn = turnId === id;
              const isHot = isLocked(id);
              const isCrew = building && contenders.includes(id);
              const arrived = pc.arriveNo !== undefined && snap.ranks[id] !== undefined;
              const rim = isHot ? '#FB7185' : isTurn || isCrew ? '#FFE27A' : 'rgba(255,255,255,0.7)';
              return (
                <div
                  key={id}
                  ref={setPieceEl(id, 'wrap')}
                  className="absolute left-0 top-0 w-0 h-0 pointer-events-none will-change-transform"
                >
                  <div ref={setPieceEl(id, 'shadow')} className="absolute left-0 top-0 w-0 h-0">
                    <div
                      className="absolute rounded-full"
                      style={{
                        left: -shadow / 2,
                        top: (-shadow * FLAT) / 2,
                        width: shadow,
                        height: shadow * FLAT,
                        background: isTurn ? 'rgba(255, 216, 77, 0.75)' : 'rgba(20, 8, 2, 0.4)',
                      }}
                    />
                  </div>
                  <div
                    ref={setPieceEl(id, 'body')}
                    className="absolute left-0 top-0 w-0 h-0 origin-top-left will-change-transform"
                  >
                    <div
                      className="absolute rounded-full"
                      style={{
                        left: -disc / 2,
                        top: (-disc * FLAT) / 2,
                        width: disc,
                        height: disc * FLAT,
                        background: colorOf(participant).solid,
                        border: `${body * 0.035}px solid ${rim}`,
                        boxShadow: `0 ${body * 0.035}px 0 rgba(40, 16, 4, 0.75)`,
                      }}
                    />
                    <div
                      className="absolute"
                      style={{ left: -body / 2, top: disc * FLAT * 0.24 - body, width: body, height: body }}
                    >
                      <div
                        className="origin-top-left"
                        style={
                          // 4px: the stage widens the spacing unit, and with it the character's own 80 px box
                          {
                            '--spacing': '4px',
                            width: 80,
                            height: 80,
                            transform: `scale(${body / 80})`,
                          } as React.CSSProperties
                        }
                      >
                        <MemberCharacter
                          participant={participant}
                          size="lg"
                          isWinner={snap.ranks[id] === 1}
                          showCatchphrase={false}
                          mood={moodOf(id)}
                          showDust={false}
                        />
                      </div>
                    </div>
                  </div>
                  <span
                    ref={setPieceEl(id, 'name')}
                    className={`absolute left-0 top-0 whitespace-nowrap px-1.5 rounded-md text-xs sm:text-sm font-black leading-tight ${
                      isHot
                        ? 'bg-rose-600 text-white'
                        : isTurn || isCrew
                          ? 'bg-amber-400 text-amber-950'
                          : arrived
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-950/80 text-white'
                    }`}
                  >
                    {participant.name}
                  </span>
                </div>
              );
            })}

            {snap.banner && <Pop key={snap.banner.key} b={snap.banner} />}

            {/* top line: only a throw worth a look (the amber row and name tag show whose turn it is) */}
            {turnId && started && !caption && (snap.bonusTurn || slow) && (
              <StageCall id={`${turnId}-${snap.bonusTurn}`} tone={slow ? 'pay' : 'turn'}>
                {snap.bonusTurn && <Redo2 aria-hidden />}
                {nameOf(turnId)}
                {snap.bonusTurn && ' 한 번 더'}
                {slow && ' · 도착 사정권'}
              </StageCall>
            )}
            {caption && (
              <div role="status" aria-live="assertive" data-climax={caption.stage}>
                <StageCard
                  key={caption.title}
                  at={caption.stage === 'build' ? 'top' : 'bottom'}
                  tone={caption.stage === 'build' ? 'final' : target === 1 ? 'win' : 'pay'}
                  title={
                    <>
                      <CaptionIcon aria-hidden />
                      <span className="break-keep">{caption.title}</span>
                    </>
                  }
                  sub={caption.sub}
                />
              </div>
            )}
            <div className="absolute -inset-[45%] z-30 pointer-events-none">
              <PhotoFlash fireKey={flashKey} />
            </div>
          </div>
        </div>
      </StageLayout>
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
    </GameShell>
  );
};
