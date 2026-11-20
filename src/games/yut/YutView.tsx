import React, { useEffect, useRef, useState } from 'react';
import { Crown, Flag } from 'lucide-react';
import { GameViewProps } from '../../types';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { resolveTargetRank } from '../../utils/rank';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useElementWidth, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import {
  CENTER,
  FINISHED,
  HOME,
  MARKED_STICK,
  RESULT_LABEL,
  STATION_XY,
  YutEvent,
  YutGame,
  YutPiece,
  YutResult,
  distanceToFinish,
} from './engine';
import { yutSfx } from './sfx';
import { meta } from './meta';
import { ClimaxCaption, ClimaxInfo, PhotoFlash, climaxSfx, decisiveArrival } from '../shared/climax';
import { emojiOf } from '../../data/roster';

/** Token colours by participant index (ring around the emoji) */
const COLORS = [
  '#ef4444',
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#0d9488',
  '#f97316',
  '#4f46e5',
  '#65a30d',
  '#0891b2',
  '#a21caf',
];
/** Captured piece flies home over this many game seconds */
const FLY = 0.6;
/** A finishing piece leaves the board toward this point */
const EXIT = { x: 0.975, y: 0.975 };
const BIG = new Set([0, 5, 10, 15, CENTER]);

type Pt = { x: number; y: number };

/** Waiting spot for a piece at home: one or two rows in the bottom triangle */
function homeSlot(order: number, n: number): Pt {
  const perRow = n <= 6 ? n : Math.ceil(n / 2);
  const row = Math.floor(order / perRow);
  const inRow = row === 0 ? Math.min(perRow, n) : n - perRow;
  const col = order % perRow;
  const gap = n <= 6 ? 0.075 : 0.068;
  return { x: 0.5 + (col - (inRow - 1) / 2) * gap, y: row === 0 ? 0.805 : 0.725 };
}

function stationPt(s: number, order: number, n: number): Pt {
  if (s === HOME) return homeSlot(order, n);
  if (s === FINISHED) return EXIT;
  return STATION_XY[s];
}

const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

interface Banner {
  key: number;
  text: string;
  sub?: string;
  kind: 'bonus' | 'capture' | 'backdo' | 'stay' | 'end';
  at?: Pt;
}

interface Snapshot {
  turnId: string;
  bonusTurn: boolean;
  result?: { r: YutResult; no: number };
  ranks: Record<string, number>;
  arrived: number;
  banner?: Banner;
  stamp?: { key: number; id: string; rank: number };
  done: boolean;
  winner: string;
  timeout: boolean;
  /** bumps on every move so the list re-sorts */
  v: number;
}

/** Big word pop for 도·개·걸·윷·모·백도 */
const RESULT_STYLE: Record<YutResult, string> = {
  backdo: 'text-sky-600',
  do: 'text-slate-800',
  gae: 'text-slate-800',
  geol: 'text-amber-700',
  yut: 'text-rose-600',
  mo: 'text-rose-600',
};

/** Floating banner that pops then fades (keyed, so each event replays it) */
const Pop: React.FC<{ b: Banner }> = ({ b }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduce = prefersReducedMotion();
    const anim = ref.current?.animate(
      reduce
        ? [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: 'translate(-50%, -50%) scale(0.4) rotate(-10deg)' },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(1.15) rotate(-4deg)', offset: 0.18 },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(1) rotate(-4deg)', offset: 0.7 },
            { opacity: 0, transform: 'translate(-50%, -60%) scale(1) rotate(-4deg)' },
          ],
      { duration: b.kind === 'end' ? 2400 : 1000, easing: 'ease-out', fill: 'forwards' },
    );
    return () => anim?.cancel();
  }, [b.kind]);
  const at = b.at ?? { x: 0.5, y: 0.5 };
  const tone =
    b.kind === 'capture'
      ? 'bg-rose-600 text-white border-rose-700'
      : b.kind === 'bonus'
        ? 'bg-amber-400 text-amber-950 border-amber-500'
        : b.kind === 'end'
          ? 'bg-slate-900 text-white border-slate-900'
          : 'bg-white text-slate-700 border-slate-300';
  return (
    <div
      ref={ref}
      className={`absolute z-40 pointer-events-none px-2.5 py-1 rounded-xl border-2 shadow-lg text-center whitespace-nowrap ${tone}`}
      style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, transform: 'translate(-50%, -50%)', opacity: 0 }}
      aria-hidden
    >
      <div className="text-sm sm:text-xl font-black leading-tight">{b.text}</div>
      {b.sub && <div className="text-[10px] sm:text-xs font-bold opacity-90 leading-tight">{b.sub}</div>}
    </div>
  );
};

/** Rank stamp at the finish corner */
const Stamp: React.FC<{ rank: number; hot: boolean }> = ({ rank, hot }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduce = prefersReducedMotion();
    const anim = ref.current?.animate(
      reduce
        ? [{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: 'translate(-50%, -50%) scale(2) rotate(-14deg)' },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(0.95) rotate(-8deg)', offset: 0.15 },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(1) rotate(-8deg)', offset: 0.75 },
            { opacity: 0, transform: 'translate(-50%, -50%) scale(1) rotate(-8deg)' },
          ],
      { duration: 1500, easing: 'ease-out', fill: 'forwards' },
    );
    return () => anim?.cancel();
  }, []);
  const p = STATION_XY[0];
  return (
    <div
      ref={ref}
      className={`absolute z-40 pointer-events-none px-2 py-0.5 rounded-lg border-2 text-sm sm:text-lg font-black whitespace-nowrap shadow-md ${
        hot ? 'bg-rose-600 border-rose-700 text-white' : 'bg-white/95 border-emerald-600 text-emerald-700'
      }`}
      style={{ left: `${(p.x - 0.12) * 100}%`, top: `${(p.y - 0.09) * 100}%`, opacity: 0 }}
      aria-hidden
    >
      {rank}등 도착
    </div>
  );
};

/** Board lines and stations (viewBox 0..100) */
const BoardArt: React.FC = React.memo(() => {
  const P = (s: number) => STATION_XY[s];
  const line = (a: number, b: number) => (
    <line x1={P(a).x * 100} y1={P(a).y * 100} x2={P(b).x * 100} y2={P(b).y * 100} />
  );
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden>
      <g stroke="#b45309" strokeOpacity={0.45} strokeWidth={0.8} strokeLinecap="round">
        {line(0, 5)}
        {line(5, 10)}
        {line(10, 15)}
        {line(15, 0)}
        {line(5, 15)}
        {line(10, 0)}
      </g>
      {STATION_XY.map((p, s) => {
        const big = BIG.has(s);
        const start = s === 0;
        return (
          <circle
            key={s}
            cx={p.x * 100}
            cy={p.y * 100}
            r={big ? 4.3 : 2.7}
            fill={start ? '#fde68a' : big ? '#fff7ed' : '#fffbeb'}
            stroke={start ? '#b45309' : '#d97706'}
            strokeWidth={big ? 0.9 : 0.6}
          />
        );
      })}
      {/* inner ring on the big stations */}
      {[0, 5, 10, 15, CENTER].map((s) => (
        <circle
          key={`in${s}`}
          cx={P(s).x * 100}
          cy={P(s).y * 100}
          r={2.6}
          fill="none"
          stroke="#d97706"
          strokeOpacity={0.5}
          strokeWidth={0.4}
        />
      ))}
    </svg>
  );
});

export const YutView: React.FC<GameViewProps> = ({ participants, targetRank, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);
  const { nameOf } = usePlayers(participants);

  const n = participants.length;
  const target = resolveTargetRank(targetRank, n);

  const gameRef = useRef<YutGame | null>(null);
  if (!gameRef.current) gameRef.current = new YutGame(participants);
  const game = gameRef.current;
  const colorOf = useRef(new Map(participants.map((p, i) => [p.id, COLORS[i % COLORS.length]]))).current;

  const [live, setLive] = useState('');
  const [snap, setSnap] = useState<Snapshot>(() => ({
    turnId: game.currentPiece?.participant.id ?? '',
    bonusTurn: false,
    ranks: {},
    arrived: 0,
    done: false,
    winner: '',
    timeout: false,
    v: 0,
  }));
  const [elapsed, setElapsed] = useState(0);
  const [lockedId, setLockedId] = useState('');
  const [contenders, setContenders] = useState<string[]>([]);
  const [caption, setCaption] = useState<ClimaxInfo | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const [slow, setSlow] = useState(false);

  const boardRef = useRef<HTMLDivElement>(null);
  const boardW = useElementWidth(boardRef, 360);
  const tokenRefs = useRef(new Map<string, HTMLDivElement>());
  const stickRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shakeRef = useRef<HTMLDivElement>(null);

  /** Per-frame step and draw, built once by the effect below (they share its closure state) */
  const frameRef = useRef<(dt: number, ts: number) => void>(() => {});

  useEffect(() => {
    const g = gameRef.current!;
    const reduce = prefersReducedMotion();
    let lastUi = 0;
    let done = false;
    let locked = '';
    let key = 0;
    let dirty = false;
    // climax: the arrival that settles the bet rank
    const decisive = decisiveArrival(g.order.length, target);
    const lastBet = target >= g.order.length;
    let st: 'none' | 'build' | 'verdict' = 'none';
    let crew: string[] = [];
    /** Frame timestamp (ms) until which the game holds on the verdict */
    let holdUntil = 0;
    let verdictShown = false;
    /** Someone in the deciding race can arrive with one throw → slow the sticks down */
    let inReach = false;

    const checkBuild = () => {
      if (st !== 'none' || decisive === 0 || g.arrived !== decisive - 1 || g.done) return;
      const board = g.order.filter((p) => p.rank === undefined);
      if (board.length < 2) return;
      const near = board
        .filter((p) => p.pos !== HOME && distanceToFinish(p.pos) <= 5)
        .sort((a, b) => distanceToFinish(a.pos) - distanceToFinish(b.pos));
      if (lastBet && board.length === 2 && (g.order.length > 2 || near.length > 0)) {
        crew = board.map((p) => p.participant.id);
      } else if (!lastBet && near.length > 0) {
        crew = near.slice(0, 3).map((p) => p.participant.id);
      } else return;
      st = 'build';
      const thrower = g.currentPiece?.participant.id ?? '';
      inReach = crew.includes(thrower) && near.some((p) => p.participant.id === thrower);
      setSlow(inReach);
      setContenders(crew);
      const names = crew.map(who);
      setCaption({
        stage: 'build',
        title: lastBet ? '마지막 승부!' : `${target}등 결정 임박!`,
        sub: names.length > 1 ? names.join(' vs ') : `${names[0]} 도착 사정권`,
      });
      climaxSfx.sting();
      later(() => setCaption((c) => (c?.stage === 'build' ? null : c)), 2600);
    };

    const lock = (id: string) => {
      if (locked || !id) return;
      locked = id;
      setLockedId(id);
      later(() => sound.playBusted(), 350);
    };

    const shake = () => {
      const el = shakeRef.current;
      if (!el || reduce) return;
      el.classList.remove('animate-shake');
      void el.offsetWidth;
      el.classList.add('animate-shake');
    };

    const who = nameOf;
    const handle = (e: YutEvent, ts: number) => {
      if (e.type === 'turn') {
        if (st === 'build') {
          const near = g.order.filter((p) => p.rank === undefined && p.pos !== HOME && distanceToFinish(p.pos) <= 5);
          if (!lastBet && near.length > 0) {
            const next = near
              .sort((a, b) => distanceToFinish(a.pos) - distanceToFinish(b.pos))
              .slice(0, 3)
              .map((p) => p.participant.id);
            if (next.join() !== crew.join()) {
              crew = next;
              setContenders(crew);
            }
          }
          // only the throw that can settle the bet rank is slowed down
          inReach = crew.includes(e.id) && near.some((p) => p.participant.id === e.id);
          setSlow(inReach);
          if (inReach) climaxSfx.heartbeat();
        }
        setSnap((s) => ({ ...s, turnId: e.id, bonusTurn: e.bonus, result: undefined }));
      } else if (e.type === 'throw') {
        yutSfx.clack();
        later(() => yutSfx.result(e.result), 60);
        setSnap((s) => ({ ...s, result: { r: e.result, no: e.no } }));
        setLive(`${who(g.currentPiece?.participant.id ?? '')} ${RESULT_LABEL[e.result]}`);
      } else if (e.type === 'stay') {
        setSnap((s) => ({
          ...s,
          banner: { key: ++key, text: '백도 · 제자리', sub: '출발 전이라 움직이지 않음', kind: 'stay' },
        }));
      } else if (e.type === 'hop') {
        if (e.station !== FINISHED) yutSfx.hop(e.index);
        dirty = true;
      } else if (e.type === 'capture') {
        yutSfx.capture();
        shake();
        const victim = g.pieces.find((p) => p.participant.id === e.victim)!;
        setLive(`${who(e.by)}이(가) ${victim.participant.name}을(를) 잡음`);
        const at = STATION_XY[e.station];
        setSnap((s) => ({
          ...s,
          banner: {
            key: ++key,
            text: '잡았다!',
            sub: `${victim.participant.name} 출발점으로`,
            kind: 'capture',
            at: { x: Math.min(0.8, Math.max(0.2, at.x)), y: Math.min(0.86, Math.max(0.14, at.y - 0.09)) },
          },
          v: s.v + 1,
        }));
      } else if (e.type === 'bonus') {
        if (e.reason !== 'capture') {
          yutSfx.bonus();
          setSnap((s) => ({
            ...s,
            banner: { key: ++key, text: `${e.reason === 'mo' ? '모' : '윷'}! 한 번 더!`, kind: 'bonus' },
          }));
        } else {
          later(() => yutSfx.bonus(), 250);
        }
      } else if (e.type === 'arrive') {
        yutSfx.arrive(e.rank === 1);
        if (e.arriveNo === decisive && !verdictShown && n > 1) {
          verdictShown = true;
          st = 'verdict';
          inReach = false;
          setSlow(false);
          const loser = lastBet ? g.order.find((p) => p.rank === g.order.length) : undefined;
          setContenders(lastBet && loser ? [loser.participant.id] : [e.id]);
          setCaption(
            lastBet && loser
              ? { stage: 'verdict', title: `${loser.participant.name} 꼴등 확정!`, sub: `${who(e.id)} 도착 · 탈출` }
              : {
                  stage: 'verdict',
                  title: `${who(e.id)} ${target}등 확정!`,
                  sub: target === 1 ? `${n}명 중 가장 먼저 도착` : `${e.arriveNo}번째 도착`,
                },
          );
          setFlashKey((k) => k + 1);
          shake();
          lock(lastBet && loser ? loser.participant.id : e.id);
          holdUntil = ts + (reduce ? 1200 : 1700);
          if (!lastBet) {
            later(() => {
              setCaption(null);
              setContenders([]);
            }, 2400);
          }
        }
        setLive(`${who(e.id)} ${e.rank}등 도착`);
        if (e.rank === target) lock(e.id);
        setSnap((s) => ({
          ...s,
          ranks: { ...s.ranks, [e.id]: e.rank },
          arrived: e.arriveNo,
          turnId: '',
          stamp: { key: ++key, id: e.id, rank: e.rank },
          v: s.v + 1,
        }));
      } else if (e.type === 'finish') {
        done = true;
        inReach = false;
        setSlow(false);
        if (!verdictShown) {
          // ended by the throw cap: no deciding arrival, so drop the build-up highlight
          setContenders([]);
          setCaption(null);
        }
        const ranks: Record<string, number> = {};
        for (const p of g.pieces) if (p.rank !== undefined) ranks[p.participant.id] = p.rank;
        const hit = g.pieces.find((p) => p.rank === target);
        if (hit) lock(hit.participant.id);
        setSnap((s) => ({
          ...s,
          ranks,
          arrived: g.arrived,
          done: true,
          winner: e.winner,
          timeout: e.timeout,
          turnId: '',
          banner:
            n > 1 && !verdictShown
              ? {
                  key: ++key,
                  text: e.timeout ? '던지기 한도 · 판정' : '경기 종료',
                  sub: e.timeout ? '남은 칸이 적은 순' : undefined,
                  kind: 'end',
                }
              : s.banner,
          v: s.v + 1,
        }));
        later(() => celebrate({ particles: 90, originY: 0.6, spread: 80 }), verdictShown ? 1400 : 500);
        later(() => onFinishRef.current(g.results()), verdictShown ? 3200 : 2000);
      }
    };

    frameRef.current = (dt: number, ts: number) => {
      if (startedRef.current && !done) {
        if (ts >= holdUntil) {
          // deciding throws: sticks tumble and land slower, moves a little slower
          const slowBy = inReach ? (g.phase === 'throw' || g.phase === 'reveal' ? 0.4 : 0.7) : 1;
          for (const e of g.update(dt * slowBy * (fastRef.current ? 2 : 1))) handle(e, ts);
          checkBuild();
        }
        if (ts - lastUi > 100 || done) {
          lastUi = ts;
          setElapsed(g.elapsed);
          if (dirty) {
            dirty = false;
            setSnap((s) => ({ ...s, v: s.v + 1 }));
          }
        }
      }
      draw(g, reduce, startedRef.current);
    };

    const draw = (gm: YutGame, reduceMotion: boolean, live: boolean) => {
      const cnt = gm.order.length;
      const mover = gm.currentPiece;
      const moving = live && !gm.done && gm.phase === 'move';
      // stationary pieces sharing a station fan out around it
      const groups = new Map<number, YutPiece[]>();
      for (const pc of gm.order) {
        if (pc.pos < 0) continue;
        if (moving && pc === mover) continue;
        const arr = groups.get(pc.pos) ?? [];
        arr.push(pc);
        groups.set(pc.pos, arr);
      }
      for (const pc of gm.order) {
        const el = tokenRefs.current.get(pc.participant.id);
        if (!el) continue;
        let pt: Pt;
        let lift = 0;
        let spin = 0;
        let opacity = 1;
        let scale = 1;
        let z = 10;
        const flyT = pc.knockAt !== undefined ? (gm.elapsed - pc.knockAt) / FLY : 1;
        if (moving && pc === mover) {
          const from = gm.hopIdx === 0 ? gm.moveFrom : gm.path[gm.hopIdx - 1];
          const to = gm.path[gm.hopIdx];
          const t = gm.phaseP;
          const e = reduceMotion ? (t < 0.5 ? 0 : 1) : t;
          pt = lerp(stationPt(from, pc.order, cnt), stationPt(to, pc.order, cnt), e);
          lift = reduceMotion ? 0 : Math.sin(Math.PI * t) * 0.035;
          if (to === FINISHED) opacity = 1 - t;
          z = 30;
        } else if (pc.pos === FINISHED) {
          pt = EXIT;
          opacity = 0;
        } else if (pc.pos === HOME && pc.knockFrom !== undefined && flyT < 1) {
          const t = Math.max(0, flyT);
          const e = reduceMotion ? 1 : 1 - Math.pow(1 - t, 2);
          pt = lerp(STATION_XY[pc.knockFrom], homeSlot(pc.order, cnt), e);
          lift = reduceMotion ? 0 : Math.sin(Math.PI * t) * 0.18;
          spin = reduceMotion ? 0 : t * 540;
          z = 35;
        } else if (pc.pos === HOME) {
          pt = homeSlot(pc.order, cnt);
        } else {
          pt = STATION_XY[pc.pos];
          const grp = groups.get(pc.pos)!;
          if (grp.length > 1) {
            const i = grp.indexOf(pc);
            const a = -Math.PI / 2 + (i / grp.length) * Math.PI * 2;
            const r = 0.022;
            pt = { x: pt.x + Math.cos(a) * r, y: pt.y + Math.sin(a) * r };
          }
        }
        if (live && pc === mover && !gm.done) {
          scale = 1.18;
          z = Math.max(z, 25);
        }
        el.style.left = `${pt.x * 100}%`;
        el.style.top = `${(pt.y - lift) * 100}%`;
        el.style.opacity = String(opacity);
        el.style.zIndex = String(z);
        el.style.transform = `translate(-50%, -50%) rotate(${spin}deg) scale(${scale})`;
      }

      // sticks: tumble while throwing, then lie showing their faces
      const cur = gm.current;
      const throwing = live && !gm.done && gm.phase === 'throw';
      for (let i = 0; i < 4; i++) {
        const el = stickRefs.current[i];
        if (!el) continue;
        let flat = cur ? cur.sticks[i] : false;
        let ty = 0;
        let rot = (i - 1.5) * 4;
        if (!live) flat = false;
        if (throwing) {
          const t = gm.phaseP;
          if (reduceMotion) {
            el.style.opacity = '0.35';
          } else {
            el.style.opacity = '1';
            flat = t < 0.85 ? Math.floor(t * 9 + i * 1.3) % 2 === 0 : flat;
            ty = -Math.sin(Math.PI * t) * 28;
            rot += (1 - t) * (i % 2 ? 300 : -260);
          }
        } else {
          el.style.opacity = '1';
        }
        el.dataset.flat = flat ? '1' : '0';
        el.style.transform = `translateY(${ty}%) rotate(${rot}deg)`;
      }
    };

    // leaving the screen cuts the tails of delayed stick and bonus notes
    return () => yutSfx.cancel();
    // game/targetRank are fixed for the lifetime of this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // the loop also draws before GO (pieces at home, sticks at rest)
  useGameLoop((dt, ts) => frameRef.current(dt, ts), true);

  // ---- derived UI ----
  const pieceOf = (id: string) => game.pieces.find((p) => p.participant.id === id);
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
  if (lockedId) {
    danger = <DangerPill locked label="당첨 확정:" name={nameOf(lockedId)} />;
  } else if (started && n > 1 && !snap.done) {
    const isLast = target === n;
    // arrivals still needed before the target rank is known
    const need = (isLast ? n - 1 : target) - snap.arrived;
    if (need === 1) {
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
        <div className="flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold border bg-rose-50 text-rose-800 border-rose-200 whitespace-nowrap">
          <span>
            {target}등 결정까지 도착 <span className="font-black tabular-nums">{need}</span>명
          </span>
          {isLast && trailer && (
            <span className="font-semibold text-rose-600">· 꼴등 유력 {trailer.participant.name}</span>
          )}
        </div>
      );
    }
  }

  // Token size by board width
  const tokenPx = Math.round(Math.min(44, Math.max(24, boardW * (n > 8 ? 0.068 : 0.078))));
  const highlightId = lockedId;
  const spotlight = contenders.length > 0;
  const turnId = snap.done ? '' : snap.turnId;
  const turnPiece = turnId ? pieceOf(turnId) : undefined;

  // live ranking: arrived by rank, then on the board by distance left
  const rows = [...game.order].sort((a, b) => {
    const ra = snap.ranks[a.participant.id];
    const rb = snap.ranks[b.participant.id];
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return distOf(a) - distOf(b) || a.order - b.order;
  });

  const result = snap.done ? undefined : snap.result;

  return (
    <GameShell
      game={meta}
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
          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-amber-300 text-[10px] sm:text-xs font-black">
            슬로모션
          </span>
        )
      }
      danger={danger}
    >
      <div className="flex flex-col md:flex-row gap-3 flex-1 items-center md:items-start md:justify-center">
        <div ref={shakeRef} className="relative w-full max-w-[min(680px,calc(100dvh-10.5rem))] min-w-0">
          {/* caption floats over the HUD so it never hides a piece on the board */}
          {caption && <ClimaxCaption info={caption} className="-top-[3.6rem] sm:-top-[3.4rem]" />}
          <div
            ref={boardRef}
            className="relative w-full aspect-square rounded-3xl border-2 border-amber-300/80 bg-amber-50 shadow-inner overflow-hidden"
          >
            <BoardArt />

            {/* corner names */}
            <span
              className="absolute text-[10px] sm:text-xs font-black text-amber-800/70"
              style={{ right: '1.5%', top: '1%' }}
            >
              모
            </span>
            <span
              className="absolute text-[10px] sm:text-xs font-black text-amber-800/70"
              style={{ left: '1.5%', top: '1%' }}
            >
              뒷모
            </span>
            <span
              className="absolute text-[10px] sm:text-xs font-black text-amber-800/70"
              style={{ left: '1.5%', bottom: '1%' }}
            >
              찌모
            </span>
            <span
              className="absolute flex items-center gap-0.5 px-1.5 rounded-md bg-amber-600 text-white text-[10px] sm:text-xs font-black leading-4"
              style={{ right: '1%', bottom: '1%' }}
            >
              <Flag className="w-3 h-3" aria-hidden />
              출발·도착
            </span>
            {game.order.some((p) => p.pos === HOME) && (
              <span
                className="absolute -translate-x-1/2 text-[10px] sm:text-xs font-bold text-amber-800/60"
                style={{
                  left: '50%',
                  top: `${(n <= 6 ? 0.805 : 0.725) * 100 - (tokenPx / Math.max(1, boardW)) * 100 * 0.62 - 4.5}%`,
                }}
              >
                출발 대기
              </span>
            )}

            {/* throw area: who throws, 4 sticks, result word */}
            <div
              className="absolute -translate-x-1/2 flex flex-col items-center pointer-events-none"
              style={{ left: '50%', top: '13.5%', width: '44%' }}
            >
              <div className="relative z-10 h-5 sm:h-6 flex items-center">
                {turnPiece && (
                  <span
                    key={`${turnId}-${snap.bonusTurn}`}
                    className={`max-w-full truncate px-2 rounded-full text-[10px] sm:text-xs font-black leading-5 animate-pop-in ${
                      slow
                        ? 'bg-rose-600 text-white'
                        : snap.bonusTurn
                          ? 'bg-amber-400 text-amber-950'
                          : 'bg-white/90 text-slate-800 border border-amber-200'
                    }`}
                  >
                    {emojiOf(turnPiece.participant)} {turnPiece.participant.name}
                    {snap.bonusTurn ? ' 한 번 더' : ' 차례'}
                    {slow && ' · 도착 사정권'}
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-end justify-center gap-[6%] w-full" style={{ height: boardW * 0.12 }}>
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    ref={(el) => {
                      stickRefs.current[i] = el;
                    }}
                    data-flat="0"
                    className="group relative h-full rounded-full border-2 bg-gradient-to-r from-amber-800 via-amber-600 to-amber-800 border-amber-900 shadow-sm data-[flat=1]:rounded-md data-[flat=1]:from-amber-100 data-[flat=1]:via-amber-50 data-[flat=1]:to-amber-100 data-[flat=1]:border-amber-500"
                    style={{ width: '13%' }}
                  >
                    <span
                      className="group-data-[flat=1]:hidden absolute inset-x-0 top-[20%] bottom-[20%] flex flex-col items-center justify-between"
                      aria-hidden
                    >
                      <span className="w-1/2 h-[2px] rounded-full bg-amber-200/70" />
                      <span className="w-1/2 h-[2px] rounded-full bg-amber-200/70" />
                      <span className="w-1/2 h-[2px] rounded-full bg-amber-200/70" />
                    </span>
                    {i === MARKED_STICK && (
                      <span className="hidden group-data-[flat=1]:block absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[8px] sm:text-[10px] font-black leading-none text-rose-600">
                        백
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <div className="h-9 sm:h-14 flex items-center justify-center">
                {result && (
                  <span
                    key={result.no}
                    className={`text-2xl sm:text-5xl font-black leading-none drop-shadow-[0_2px_0_rgba(255,255,255,0.9)] animate-pop-in ${RESULT_STYLE[result.r]}`}
                  >
                    {RESULT_LABEL[result.r]}
                  </span>
                )}
              </div>
            </div>

            {/* pieces */}
            {game.order.map((pc) => {
              const id = pc.participant.id;
              const isTurn = turnId === id;
              const isHot = highlightId === id;
              const isWinner = snap.winner === id;
              const isCrew = spotlight && contenders.includes(id);
              const dim = spotlight && !isCrew && !isTurn && snap.ranks[id] === undefined;
              return (
                <div
                  key={id}
                  ref={(el) => {
                    if (el) tokenRefs.current.set(id, el);
                    else tokenRefs.current.delete(id);
                  }}
                  className="absolute"
                  style={{
                    left: '50%',
                    top: '50%',
                    width: tokenPx,
                    height: tokenPx,
                    transform: 'translate(-50%, -50%)',
                  }}
                  title={pc.participant.name}
                >
                  <div
                    className={`w-full h-full rounded-full flex items-center justify-center bg-white shadow-md ${
                      isTurn ? 'ring-4 ring-amber-400/80' : ''
                    } ${isHot ? 'ring-4 ring-rose-500' : ''} ${isWinner ? 'ring-4 ring-amber-400' : ''} ${
                      isCrew && !isHot ? 'ring-[6px] ring-amber-400 shadow-[0_0_18px_6px_rgba(251,191,36,0.7)]' : ''
                    } ${dim ? 'opacity-35' : ''} transition-opacity duration-300`}
                    style={{ border: `3px solid ${colorOf.get(id)}`, fontSize: tokenPx * 0.52 }}
                  >
                    <span aria-hidden className="leading-none">
                      {emojiOf(pc.participant)}
                    </span>
                  </div>
                </div>
              );
            })}

            {snap.stamp && <Stamp key={snap.stamp.key} rank={snap.stamp.rank} hot={snap.stamp.rank === target} />}
            {snap.banner && <Pop key={snap.banner.key} b={snap.banner} />}
            <PhotoFlash fireKey={flashKey} />
          </div>
        </div>

        <ol
          className="w-full md:w-64 lg:w-72 shrink-0 bg-white/95 rounded-2xl border border-amber-200 p-2 grid grid-cols-2 md:grid-cols-1 gap-1 content-start"
          aria-label="실시간 순위"
        >
          {rows.map((p) => {
            const id = p.participant.id;
            const rank = snap.ranks[id];
            const arrived = rank !== undefined && !p.leftover && !p.judged;
            const isHot = highlightId === id;
            const isTurn = turnId === id;
            const isCrew = spotlight && contenders.includes(id);
            const left = distOf(p);
            return (
              <li
                key={id}
                className={`flex items-center gap-1.5 px-2 py-1.5 lg:py-2 rounded-xl text-xs lg:text-sm transition-colors ${
                  isHot
                    ? 'bg-rose-100 ring-1 ring-rose-400'
                    : isCrew
                      ? 'bg-amber-100 ring-2 ring-amber-500'
                      : isTurn
                        ? 'bg-amber-100 ring-1 ring-amber-400'
                        : arrived
                          ? 'bg-emerald-50'
                          : 'bg-slate-50'
                }`}
              >
                <span
                  className={`w-8 shrink-0 text-center font-black tabular-nums ${arrived ? 'text-emerald-600' : rank ? 'text-rose-500' : 'text-slate-400'}`}
                >
                  {rank ? `${rank}등` : '–'}
                </span>
                <span
                  aria-hidden
                  className="w-5 h-5 shrink-0 rounded-full bg-white flex items-center justify-center text-[11px]"
                  style={{ border: `2px solid ${colorOf.get(id)}` }}
                >
                  {emojiOf(p.participant)}
                </span>
                <span className="font-bold truncate flex-1 text-slate-800">{p.participant.name}</span>
                <span
                  className={`shrink-0 text-[11px] font-bold tabular-nums ${
                    arrived ? 'text-emerald-700' : isTurn ? 'text-amber-700' : 'text-slate-500'
                  }`}
                >
                  {snap.winner === id ? (
                    <Crown className="w-3.5 h-3.5 text-amber-500" aria-label="1등" />
                  ) : arrived ? (
                    '도착'
                  ) : p.pos === HOME ? (
                    '대기'
                  ) : (
                    `${left}칸`
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
    </GameShell>
  );
};
