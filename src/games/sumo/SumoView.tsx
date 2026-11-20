import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Crown, ShieldCheck, Skull, Swords, Target } from 'lucide-react';
import { GameViewProps } from '../../types';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { resolveTargetRank } from '../../utils/rank';
import { rankWord } from '../../data/betItems';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useElementWidth, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { ExitKind, STANDOFF, SumoEvent, SumoGame } from './engine';
import { meta } from './meta';
import { discStyle, emojiOf } from '../../data/roster';

/** Ring radius 1 (world) as a share of the board width */
const RING_SHARE = 0.42;
/** Spark pool size (strong hits reuse these elements) */
const SPARKS = 6;
/** Out bodies fade over this many sim seconds */
const FADE = 1.1;
/** Slow motion: time scale while a finalist teeters on the edge, and its real-time budget per game */
const SLOW_SCALE = 0.3;
const SLOW_BUDGET = 3;
/** After the deciding ring-out the fly-off plays this slow for this long (sim seconds) */
const AFTER_SLOW = 0.4;
const AFTER_SLOW_FOR = 0.9;
/** Result screen opens this long after the finish */
const RESULT_DELAY = 3000;

interface OutInfo {
  rank: number;
  outNo?: number;
  kind?: ExitKind;
}

interface Snapshot {
  alive: number;
  out: Record<string, OutInfo>;
  lastOut?: { id: string; rank: number; outNo: number; kind: ExitKind; x: number; y: number };
  survivor: string;
  timeout: boolean;
  /** Alive body closest to the ring edge */
  riskId: string;
  /** Alive body closest to the centre */
  safeId: string;
  sudden: boolean;
  shrinking: boolean;
  /** Two left (the final) */
  finalists: string[];
  standoff: boolean;
  nextKind?: ExitKind;
  nextRank?: number;
}

/** Stamp at the spot a body left the ring; pops, holds, fades */
const KoStamp: React.FC<{ x: number; y: number; rank: number; kind: ExitKind; big: boolean }> = ({
  x,
  y,
  rank,
  kind,
  big,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduce = prefersReducedMotion();
    const anim = ref.current?.animate(
      reduce
        ? [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: 'translate(-50%, -50%) scale(0.4) rotate(-25deg)' },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(1.25) rotate(-8deg)', offset: 0.15 },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(1) rotate(-8deg)', offset: 0.7 },
            { opacity: 0, transform: 'translate(-50%, -50%) scale(1.1) rotate(-8deg)' },
          ],
      { duration: 1700, easing: 'ease-out', fill: 'forwards' },
    );
    return () => anim?.cancel();
  }, []);
  const safe = kind === 'safe';
  const Icon = safe ? ShieldCheck : Skull;
  return (
    <div
      ref={ref}
      className={`absolute z-30 pointer-events-none flex items-center gap-1 px-2 py-0.5 rounded-lg border-2 font-black whitespace-nowrap shadow-md ${
        big ? 'text-base sm:text-xl' : 'text-sm sm:text-lg'
      } ${safe ? 'bg-emerald-50 border-emerald-500 text-emerald-700' : 'bg-white/95 border-rose-500 text-rose-600'}`}
      style={{ left: `${x * 100}%`, top: `${y * 100}%`, transform: 'translate(-50%, -50%) rotate(-8deg)', opacity: 0 }}
      aria-hidden
    >
      <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
      {safe ? '탈출' : '탈락'} {rank}등
    </div>
  );
};

export const SumoView: React.FC<GameViewProps> = ({ participants, targetRank, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);
  const { nameOf } = usePlayers(participants);

  const n = participants.length;
  const target = resolveTargetRank(targetRank, n);
  /** Bet rank in words: 꼴등 reads better than "10등" for the last place */
  const tLabel = rankWord(target, n);

  const gameRef = useRef<SumoGame | null>(null);
  if (!gameRef.current) gameRef.current = new SumoGame(participants, target);

  const [snap, setSnap] = useState<Snapshot>(() => ({
    alive: n,
    out: {},
    survivor: '',
    timeout: false,
    riskId: '',
    safeId: '',
    sudden: false,
    shrinking: false,
    finalists: [],
    standoff: false,
    nextKind: gameRef.current!.nextKind,
    nextRank: gameRef.current!.nextRank,
  }));
  const [elapsed, setElapsed] = useState(0);
  const [overlay, setOverlay] = useState<'' | 'final' | 'reveal'>('');
  const boardRef = useRef<HTMLDivElement>(null);
  const boardW = useElementWidth(boardRef, 360);
  const boardWRef = useLatest(boardW);
  const shakeRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const spotRef = useRef<HTMLDivElement>(null);
  const slowRef = useRef<HTMLDivElement>(null);
  const bodyEls = useRef(new Map<string, { wrap: HTMLDivElement | null; flip: HTMLDivElement | null }>()).current;
  const sparkEls = useRef<(HTMLDivElement | null)[]>([]);

  /** Per-frame step and draw, built once by the layout effect below (they share its closure state) */
  const frameRef = useRef<(realDt: number, ts: number) => void>(() => {});
  const drawRef = useRef<(ts: number) => void>(() => {});

  useLayoutEffect(() => {
    const game = gameRef.current!;
    const reduce = prefersReducedMotion();
    let lastUi = 0;
    let lastHitSound = 0;
    let sparkNext = 0;
    let done = false;
    // view clock that keeps running after the engine stops, so late ring-outs finish their fly-out
    let afterDone = 0;
    // slow motion
    let timeScale = 1;
    let slowUsed = 0;
    // heartbeat in the final
    let beatClock = 0;
    let lastBeat = -1e9;
    let stopDrum: () => void = () => {};

    const knockFx = (big: boolean) => {
      const shake = shakeRef.current;
      if (shake && !reduce) {
        shake.classList.remove('animate-shake');
        void shake.offsetWidth;
        shake.classList.add('animate-shake');
      }
      flashRef.current?.animate([{ opacity: reduce ? 0.3 : big ? 0.95 : 0.7 }, { opacity: 0 }], {
        duration: big ? 900 : 420,
        easing: 'ease-out',
      });
    };

    const spark = (x: number, y: number, strength: number) => {
      const el = sparkEls.current[sparkNext];
      sparkNext = (sparkNext + 1) % SPARKS;
      if (!el) return;
      const W = boardWRef.current;
      const s = W * RING_SHARE;
      const big = strength > 1.3;
      el.textContent = big ? '쿵!' : '퍽';
      el.className = `absolute left-0 top-0 z-20 pointer-events-none font-black leading-none ${
        big ? 'text-rose-600 text-lg sm:text-2xl' : 'text-amber-600 text-sm sm:text-lg'
      }`;
      const px = W / 2 + x * s;
      const py = W / 2 + y * s;
      const base = `translate(${px}px, ${py}px) translate(-50%, -50%)`;
      el.animate(
        reduce
          ? [
              { opacity: 1, transform: base },
              { opacity: 0, transform: base },
            ]
          : [
              { opacity: 1, transform: `${base} scale(0.5)` },
              { opacity: 1, transform: `${base} scale(${big ? 1.3 : 1.1})`, offset: 0.3 },
              { opacity: 0, transform: `${base} translateY(-10px) scale(1)` },
            ],
        { duration: big ? 520 : 320, easing: 'ease-out', fill: 'forwards' },
      );
    };

    const snapshotLive = () => {
      const alive = game.alive;
      let riskId = '';
      let safeId = '';
      let risk = -1;
      let safe = Infinity;
      for (const b of alive) {
        const d = Math.hypot(b.x, b.y) / game.ring;
        if (d > risk) {
          risk = d;
          riskId = b.participant.id;
        }
        if (d < safe) {
          safe = d;
          safeId = b.participant.id;
        }
      }
      const standoff = game.standoff > 0;
      setSnap((s) =>
        s.riskId === riskId &&
        s.safeId === safeId &&
        s.sudden === game.suddenDeath &&
        s.shrinking === game.shrinking &&
        s.standoff === standoff
          ? s
          : { ...s, riskId, safeId, sudden: game.suddenDeath, shrinking: game.shrinking, standoff },
      );
    };

    const handle = (e: SumoEvent, ts: number) => {
      if (e.type === 'hit') {
        if (ts - lastHitSound > 75) {
          lastHitSound = ts;
          if (e.strength > 1.1) sound.playThud(Math.min(1, (e.strength - 1) / 1.2));
          else sound.playPluck(Math.min(1, e.strength / 1.4), 0.04);
        }
        if (e.strength > 0.8) spark(e.x, e.y, e.strength);
      } else if (e.type === 'shrink') {
        sound.playWhoosh();
      } else if (e.type === 'final') {
        setSnap((s) => ({ ...s, finalists: [...e.ids], standoff: game.standoff > 0 }));
        setOverlay('final');
        if (game.standoff > 0) {
          stopDrum = sound.playDrumroll(STANDOFF / (fastRef.current ? 2 : 1));
        } else {
          // two players from the start: no standoff, just a short title card
          sound.playDangerSwap();
          later(() => setOverlay((o) => (o === 'final' ? '' : o)), 1300);
        }
      } else if (e.type === 'fight') {
        stopDrum();
        sound.playGo();
        setOverlay((o) => (o === 'final' ? '' : o));
        setSnap((s) => ({ ...s, standoff: false }));
      } else if (e.type === 'suddenDeath') {
        sound.playWhistle();
      } else if (e.type === 'out') {
        sound.playExplosion();
        knockFx(e.decisive);
        if (e.kind === 'safe') later(() => sound.playFinishLine(false), 180);
        setSnap((s) => ({
          ...s,
          alive: game.alive.length,
          out: { ...s.out, [e.id]: { rank: e.rank, outNo: e.outNo, kind: e.kind } },
          lastOut: { id: e.id, rank: e.rank, outNo: e.outNo, kind: e.kind, x: e.x, y: e.y },
          nextKind: game.nextKind,
          nextRank: game.nextRank,
        }));
      } else if (e.type === 'finish') {
        done = true;
        stopDrum();
        const out: Snapshot['out'] = {};
        for (const r of game.bodies) if (r.rank) out[r.participant.id] = { rank: r.rank, outNo: r.outNo, kind: r.kind };
        setSnap((s) => ({
          ...s,
          alive: game.alive.length,
          survivor: e.survivor,
          timeout: e.timeout,
          out,
          riskId: '',
          standoff: false,
          nextKind: undefined,
          nextRank: undefined,
        }));
        setOverlay('');
        later(() => {
          sound.playBusted();
          setOverlay('reveal');
        }, 650);
        later(() => celebrate({ particles: 90, originY: 0.6, spread: 80 }), 1100);
        later(() => onFinishRef.current(game.results()), RESULT_DELAY);
      }
    };

    /** A finalist near the edge and still moving outward: the moment worth slowing down */
    const teetering = () => {
      if (!game.final || game.standoff > 0 || done) return false;
      for (const b of game.alive) {
        const d = Math.hypot(b.x, b.y);
        if (d < 1e-6) continue;
        const vr = (b.vx * b.x + b.vy * b.y) / d;
        if (d / game.ring > 0.8 && vr > 0.15) return true;
      }
      return false;
    };

    const heartbeat = (realDt: number, ts: number) => {
      if (!game.final || done || game.alive.length !== 2) return;
      beatClock += realDt;
      // closer to the edge → faster beat (0.8 s → 0.38 s)
      let edge = 0;
      for (const b of game.alive) edge = Math.max(edge, Math.hypot(b.x, b.y) / game.ring);
      const interval = 0.8 - 0.42 * Math.min(1, Math.max(0, (edge - 0.3) / 0.6));
      if (beatClock >= interval) {
        beatClock = 0;
        lastBeat = ts;
        sound.playBeep(62, 0.09, 'sine', 0.32);
        later(() => sound.playBeep(50, 0.1, 'sine', 0.24), 120);
      }
    };

    const draw = (ts: number) => {
      const W = boardWRef.current;
      const s = W * RING_SHARE;
      const ring = ringRef.current;
      const ringPx = game.ring * s;
      if (ring) {
        const d = 2 * ringPx;
        ring.style.width = `${d}px`;
        ring.style.height = `${d}px`;
        if (game.shrinking || (game.final && !done)) {
          const pulse = reduce ? 0.7 : 0.5 + 0.5 * Math.sin(ts / (game.final ? 90 : 160));
          ring.style.borderColor = `rgba(225, 29, 72, ${0.45 + pulse * 0.5})`;
          ring.style.boxShadow = `0 0 ${6 + pulse * 18}px rgba(244, 63, 94, ${0.25 + pulse * 0.35}), inset 0 0 24px rgba(180, 83, 9, 0.18)`;
        } else {
          ring.style.borderColor = '';
          ring.style.boxShadow = '';
        }
      }
      const spot = spotRef.current;
      if (spot) {
        if (game.final && n > 1) {
          const beat = reduce ? 0 : Math.exp(-(ts - lastBeat) / 160);
          const a = 0.46 + 0.14 * beat;
          spot.style.opacity = '1';
          spot.style.background = `radial-gradient(circle at 50% 50%, rgba(28,18,8,0) ${ringPx + 6}px, rgba(28,18,8,${a}) ${ringPx + 46}px)`;
        } else {
          spot.style.opacity = '0';
        }
      }
      if (slowRef.current) slowRef.current.style.opacity = timeScale < 0.6 ? '1' : '0';
      for (const b of game.bodies) {
        const els = bodyEls.get(b.participant.id);
        if (!els?.wrap) continue;
        const px = W / 2 + b.x * s;
        const py = W / 2 + b.y * s;
        let extra = '';
        let opacity = 1;
        if (!b.alive && b.outNo !== undefined && b.outAt !== undefined) {
          const t = Math.min(1, (game.elapsed + afterDone - b.outAt) / FADE);
          opacity = 1 - t;
          extra = reduce ? '' : ` rotate(${t * 540}deg) scale(${1 - t * 0.45})`;
        } else if (b.dash > 0 && !reduce) {
          extra = ` scale(${1 + b.dash * 0.25})`;
        }
        els.wrap.style.transform = `translate(${px}px, ${py}px)${extra}`;
        els.wrap.style.opacity = String(opacity);
        // depth by row, kept in 10..19 so sparks (z-20) and stamps (z-30) stay on top
        els.wrap.style.zIndex = String(b.alive ? 10 + Math.round((py / Math.max(1, W)) * 9) : 5);
        if (els.flip && Math.abs(b.vx) > 0.05) els.flip.style.transform = b.vx < 0 ? 'scaleX(-1)' : '';
      }
    };

    frameRef.current = (realDt: number, ts: number) => {
      if (startedRef.current) {
        const speed = fastRef.current ? 2 : 1;
        // slow motion when a finalist teeters on the edge (limited budget so it never drags)
        const wantSlow = slowUsed < SLOW_BUDGET && teetering();
        const goal = wantSlow ? SLOW_SCALE : 1;
        timeScale += (goal - timeScale) * Math.min(1, realDt * (wantSlow ? 14 : 5));
        if (timeScale < 0.95) slowUsed += realDt;
        if (done) {
          const slowAfter = afterDone < AFTER_SLOW_FOR ? AFTER_SLOW : 1;
          afterDone += realDt * speed * slowAfter;
          timeScale = 1;
          for (const e of game.update(realDt * speed * slowAfter)) handle(e, ts);
        } else {
          for (const e of game.update(realDt * speed * timeScale)) handle(e, ts);
          heartbeat(realDt * speed, ts);
        }
        if (!done && ts - lastUi > 100) {
          lastUi = ts;
          setElapsed(game.elapsed);
          snapshotLive();
        }
      }
      draw(ts);
    };
    drawRef.current = draw;

    return () => stopDrum();
    // game/targetRank are fixed for the lifetime of this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // bodies and ring get their position before the first paint, and again whenever the board resizes
  useLayoutEffect(() => drawRef.current(performance.now()), [boardW]);
  // the loop also draws before GO, so a resize before the start is followed too
  useGameLoop((dt, ts) => frameRef.current(dt, ts), true);

  useEffect(() => {
    if (snap.survivor) setElapsed(gameRef.current!.elapsed);
  }, [snap.survivor]);

  // ---- derived UI ----
  const game = gameRef.current;
  const outCount = Object.values(snap.out).filter((o) => o.outNo).length;
  const live = started && !snap.survivor && n > 1;
  const inFinal = live && snap.finalists.length === 2;
  const lockedId = snap.survivor;
  const classic = target === 1;

  /** What the next ring-out means, e.g. "먼저 나가는 쪽 탈출 · 남으면 꼴등 당첨" */
  const nextOutText = snap.nextKind === 'safe' ? '먼저 나가는 쪽 탈출' : `밀려나면 ${snap.nextRank ?? ''}등 탈락`;
  const finalText = `${nextOutText} · 남으면 ${tLabel} 당첨`;

  const rule =
    n <= 1
      ? { title: '단독 출전', text: '혼자라서 바로 1등 확정' }
      : classic
        ? { title: '최후의 1인', text: '링 밖으로 밀려나면 탈락 · 끝까지 버티면 1등 당첨' }
        : target === n
          ? { title: '벌칙 링', text: '링 밖으로 나가면 안전 · 끝까지 링에 남으면 꼴등 당첨' }
          : {
              title: '벌칙 링',
              text: `먼저 밀려난 ${n - target}명은 탈락, 그다음부터 링 밖은 안전 · 끝까지 남으면 ${target}등 당첨`,
            };

  let danger: React.ReactNode = null;
  if (lockedId) {
    danger = <DangerPill locked label="당첨 확정:" name={nameOf(lockedId)} />;
  } else if (inFinal && snap.safeId) {
    danger = <DangerPill locked={false} pulse label={`${tLabel} 당첨 유력:`} name={nameOf(snap.safeId)} />;
  } else if (started && n > 1) {
    danger = (
      <div className="px-3 py-1 rounded-full text-xs font-bold border bg-rose-50 text-rose-800 border-rose-200 whitespace-nowrap">
        {tLabel} 당첨까지 링아웃 <span className="font-black tabular-nums">{n - 1 - outCount}</span>회
      </div>
    );
  }

  const highlightId = lockedId || (inFinal ? snap.safeId : '');
  const scale = boardW * RING_SHARE;
  const small = boardW < 440;

  // live ranking: bodies in the ring first, then those out (best rank first)
  const rows = [...game.bodies].sort((a, b) => {
    const ra = snap.out[a.participant.id]?.rank ?? 0;
    const rb = snap.out[b.participant.id]?.rank ?? 0;
    if (!ra && !rb) return a.seat - b.seat;
    if (!ra) return -1;
    if (!rb) return 1;
    return ra - rb;
  });

  const stampPt = snap.lastOut
    ? (() => {
        const d = Math.hypot(snap.lastOut.x, snap.lastOut.y) || 1;
        // just outside the ring edge where the body left, kept on the board
        const r = Math.min(1.08, d + 0.08);
        const x = 0.5 + (snap.lastOut.x / d) * r * RING_SHARE;
        const y = 0.5 + (snap.lastOut.y / d) * r * RING_SHARE;
        // keep clear of the top banner and the bottom caption
        const minY = Math.abs(x - 0.5) < 0.3 ? 0.26 : 0.2;
        const maxY = Math.abs(x - 0.5) < 0.3 ? 0.84 : 0.9;
        return { x: Math.min(0.82, Math.max(0.18, x)), y: Math.min(maxY, Math.max(minY, y)) };
      })()
    : null;

  const survivorText = snap.timeout
    ? `시간 종료 · 중앙에 가장 가까워 ${tLabel} 당첨`
    : classic
      ? '최후의 1인 · 1등 당첨'
      : `끝까지 링에 남아 ${tLabel} 당첨`;

  return (
    <GameShell
      game={meta}
      count={count}
      goText={n > 1 ? `끝까지 남으면 ${tLabel} 당첨!` : '씨름 시작!'}
      elapsed={elapsed}
      remaining={{ left: snap.alive, total: n, label: '링 안' }}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        <>
          {live && snap.sudden ? (
            <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-black animate-pulse">
              서든데스
            </span>
          ) : inFinal ? (
            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-black">결승</span>
          ) : live && snap.shrinking ? (
            <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
              링 축소 중
            </span>
          ) : null}
        </>
      }
      danger={danger}
    >
      <div className="flex flex-col md:flex-row gap-3 flex-1 items-center md:items-start md:justify-center">
        <div ref={shakeRef} className="w-full max-w-[min(600px,calc(100dvh-11.5rem))] min-w-0">
          <div
            ref={boardRef}
            className="relative w-full aspect-square rounded-[2.5rem] border-2 border-amber-300/80 bg-amber-100/60 shadow-inner overflow-hidden"
          >
            {/* starting ring outline */}
            <div
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-amber-400/50"
              style={{ width: `${RING_SHARE * 200}%`, height: `${RING_SHARE * 200}%` }}
            />
            {/* live ring (size/colour driven per frame) */}
            <div
              ref={ringRef}
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[6px] sm:border-8 border-amber-700/60 bg-gradient-to-br from-amber-50 via-orange-50 to-amber-200/80"
              style={{ boxShadow: 'inset 0 0 24px rgba(180, 83, 9, 0.18)' }}
            >
              {/* shikiri lines */}
              <div className="absolute left-[34%] top-1/2 -translate-y-1/2 w-[3px] h-[14%] rounded bg-amber-800/25" />
              <div className="absolute right-[34%] top-1/2 -translate-y-1/2 w-[3px] h-[14%] rounded bg-amber-800/25" />
            </div>

            {/* final spotlight: everything outside the ring dims (gradient driven per frame) */}
            <div
              ref={spotRef}
              className="absolute inset-0 z-[8] pointer-events-none transition-opacity duration-700"
              style={{ opacity: 0 }}
              aria-hidden
            />

            {/* top banner: last ring-out / final / survivor */}
            <div className="absolute inset-x-0 top-2 sm:top-3 z-40 flex justify-center pointer-events-none px-3">
              {snap.survivor ? (
                <div
                  key="win"
                  className={`animate-pop-in flex items-center gap-1.5 px-3 py-1 rounded-full shadow-md text-xs sm:text-sm font-black ${
                    classic ? 'bg-amber-400 text-amber-950' : 'bg-rose-600 text-white'
                  }`}
                >
                  {classic ? <Crown className="w-4 h-4" /> : <Target className="w-4 h-4" />}
                  <span className="truncate max-w-[10rem]">{nameOf(snap.survivor)}</span>
                  <span>{tLabel} 당첨</span>
                </div>
              ) : inFinal && !snap.standoff ? (
                <div
                  key="final"
                  className="animate-pop-in flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 text-white shadow-md text-xs sm:text-sm font-black"
                >
                  <span className="truncate max-w-[7rem]">{nameOf(snap.finalists[0])}</span>
                  <Swords className="w-4 h-4 text-amber-300" aria-label="대" />
                  <span className="truncate max-w-[7rem]">{nameOf(snap.finalists[1])}</span>
                </div>
              ) : snap.lastOut && !inFinal ? (
                <div
                  key={`o${snap.lastOut.outNo}`}
                  className={`animate-pop-in flex items-center gap-1.5 px-3 py-1 rounded-full shadow-md text-xs sm:text-sm font-black border ${
                    snap.lastOut.kind === 'safe'
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-white/95 text-slate-900 border-rose-200'
                  }`}
                >
                  {snap.lastOut.kind === 'safe' ? (
                    <ShieldCheck className="w-4 h-4" />
                  ) : (
                    <Skull className="w-4 h-4 text-rose-500" />
                  )}
                  <span className="truncate max-w-[10rem]">
                    {nameOf(snap.lastOut.id)} {snap.lastOut.kind === 'safe' ? '탈출' : '탈락'}
                  </span>
                  <span className={snap.lastOut.kind === 'safe' ? 'text-emerald-100' : 'text-rose-600'}>
                    {snap.lastOut.rank}등
                  </span>
                </div>
              ) : null}
            </div>

            {/* slow motion tag (opacity driven per frame) */}
            <div
              ref={slowRef}
              className="absolute right-3 top-12 sm:top-14 z-40 px-2 py-0.5 rounded-md bg-slate-900/85 text-white text-[10px] sm:text-xs font-black tracking-wider pointer-events-none transition-opacity duration-200"
              style={{ opacity: 0 }}
              aria-hidden
            >
              슬로 모션
            </div>

            {/* bodies (position/opacity driven per frame) */}
            {game.bodies.map((b) => {
              const id = b.participant.id;
              const D = 2 * b.r * scale;
              const out = snap.out[id];
              const isOut = !!out?.outNo || (!!out && snap.survivor !== id && !!snap.survivor);
              const isSafe = isOut && out?.kind === 'safe';
              const isSurvivor = snap.survivor === id;
              const isHot = highlightId === id;
              const isFinalist = inFinal && snap.finalists.includes(id);
              return (
                <div
                  key={id}
                  ref={(el) => {
                    const cur = bodyEls.get(id) ?? { wrap: null, flip: null };
                    cur.wrap = el;
                    bodyEls.set(id, cur);
                  }}
                  className="absolute left-0 top-0 w-0 h-0 pointer-events-none"
                >
                  <div
                    className={`absolute rounded-full border-2 shadow-md overflow-hidden flex items-center justify-center ${isOut && !isSafe ? 'grayscale' : ''} ${
                      isSurvivor ? (classic ? 'ring-4 ring-amber-400' : 'ring-4 ring-rose-500') : ''
                    } ${isHot && !isSurvivor ? 'ring-4 ring-rose-500' : isFinalist && !isSurvivor ? 'ring-4 ring-white' : ''}`}
                    style={{ ...discStyle(b.participant), width: D, height: D, left: -D / 2, top: -D / 2 }}
                  >
                    <div
                      ref={(el) => {
                        const cur = bodyEls.get(id) ?? { wrap: null, flip: null };
                        cur.flip = el;
                        bodyEls.set(id, cur);
                      }}
                      className="shrink-0"
                    >
                      <div style={{ width: 80, height: 80, transform: `scale(${(D * 0.92) / 80})` }}>
                        <MemberCharacter
                          participant={b.participant}
                          size="lg"
                          isWinner={isSurvivor && classic}
                          mood={
                            isSurvivor ? 'sweat' : isOut ? (isSafe ? 'happy' : 'dizzy') : isHot ? 'shock' : 'normal'
                          }
                          showDust={false}
                        />
                      </div>
                    </div>
                  </div>
                  {isSurvivor &&
                    (classic ? (
                      <Crown
                        className="absolute w-5 h-5 sm:w-6 sm:h-6 text-amber-500 drop-shadow"
                        style={{ left: small ? -10 : -12, top: -D / 2 - (small ? 18 : 22) }}
                      />
                    ) : (
                      <Target
                        className="absolute w-5 h-5 sm:w-6 sm:h-6 text-rose-600 drop-shadow"
                        style={{ left: small ? -10 : -12, top: -D / 2 - (small ? 18 : 22) }}
                      />
                    ))}
                  <span
                    className={`absolute -translate-x-1/2 whitespace-nowrap max-w-[5rem] truncate px-1 rounded text-[10px] sm:text-xs font-bold leading-4 shadow-xs ${
                      isHot
                        ? 'bg-rose-600 text-white'
                        : isSafe
                          ? 'bg-emerald-100 text-emerald-700'
                          : isOut
                            ? 'bg-slate-200 text-slate-400'
                            : isSurvivor
                              ? 'bg-amber-400 text-amber-950'
                              : 'bg-white/90 text-slate-800'
                    }`}
                    style={{ top: D / 2 + 1, left: 0 }}
                  >
                    {b.participant.name}
                  </span>
                </div>
              );
            })}

            {/* hit sparks pool */}
            {Array.from({ length: SPARKS }, (_, i) => (
              <div
                key={`spark-${i}`}
                ref={(el) => {
                  sparkEls.current[i] = el;
                }}
                className="absolute left-0 top-0 opacity-0 pointer-events-none"
                aria-hidden
              />
            ))}

            {snap.lastOut && stampPt && (
              <KoStamp
                key={`ko-${snap.lastOut.outNo}`}
                x={stampPt.x}
                y={stampPt.y}
                rank={snap.lastOut.rank}
                kind={snap.lastOut.kind}
                big={!!snap.survivor}
              />
            )}

            {/* bottom caption: what leaving the ring means right now */}
            {live && snap.nextKind && !overlay && (
              <div className="absolute inset-x-0 bottom-1.5 sm:bottom-3 z-40 flex justify-center pointer-events-none px-3">
                <div
                  key={inFinal ? 'final' : `${snap.nextKind}-${snap.nextRank}`}
                  className={`animate-pop-in flex items-center gap-1.5 px-3 py-1 rounded-full shadow-sm text-[11px] sm:text-sm font-black border whitespace-nowrap ${
                    inFinal
                      ? 'bg-slate-900 text-white border-slate-900'
                      : snap.nextKind === 'safe'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : 'bg-white/95 text-rose-700 border-rose-300'
                  }`}
                >
                  {snap.nextKind === 'safe' ? (
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden />
                  ) : (
                    <Skull className="w-4 h-4 shrink-0" aria-hidden />
                  )}
                  {inFinal
                    ? finalText
                    : `지금 나가면 ${snap.nextKind === 'safe' ? '탈출' : '탈락'} · ${snap.nextRank}등`}
                </div>
              </div>
            )}

            {/* centre card: final intro / bet reveal */}
            {overlay === 'final' && snap.finalists.length === 2 && (
              <div className="absolute inset-x-0 top-2 sm:top-3 z-40 flex justify-center pointer-events-none px-3">
                <div className="animate-pop-in text-center bg-slate-900/90 text-white rounded-3xl px-5 py-3 sm:px-8 sm:py-4 shadow-2xl max-w-full">
                  <p className="text-xl sm:text-4xl font-black text-amber-300">
                    {n === 2 ? '1대1 맞대결!' : '최후의 2인!'}
                  </p>
                  <p className="mt-1 sm:mt-2 flex items-center justify-center gap-2 text-base sm:text-2xl font-black">
                    <span className="truncate max-w-[8rem] sm:max-w-[12rem]">{nameOf(snap.finalists[0])}</span>
                    <Swords className="w-5 h-5 sm:w-7 sm:h-7 text-rose-400 shrink-0" aria-label="대" />
                    <span className="truncate max-w-[8rem] sm:max-w-[12rem]">{nameOf(snap.finalists[1])}</span>
                  </p>
                  <p className="mt-2 text-xs sm:text-base font-bold text-slate-200">{finalText}</p>
                </div>
              </div>
            )}
            {overlay === 'reveal' && snap.survivor && (
              <div className="absolute inset-x-0 bottom-3 sm:bottom-6 z-40 flex justify-center pointer-events-none px-4">
                <div
                  className={`animate-pop-in text-center rounded-3xl px-5 py-3 sm:px-8 sm:py-4 shadow-2xl max-w-full ${
                    classic ? 'bg-amber-400 text-amber-950' : 'bg-rose-600 text-white'
                  }`}
                >
                  <p className="flex items-center justify-center gap-2 text-2xl sm:text-4xl font-black">
                    {classic ? (
                      <Crown className="w-6 h-6 sm:w-9 sm:h-9 shrink-0" aria-hidden />
                    ) : (
                      <Target className="w-6 h-6 sm:w-9 sm:h-9 shrink-0" aria-hidden />
                    )}
                    <span className="truncate">{nameOf(snap.survivor)}</span>
                  </p>
                  <p className="mt-1 text-xs sm:text-base font-bold opacity-90">{survivorText}</p>
                </div>
              </div>
            )}

            <div ref={flashRef} className="absolute inset-0 bg-rose-100 opacity-0 pointer-events-none z-30" />
          </div>
        </div>

        <div className="w-full md:w-60 shrink-0 flex flex-col gap-2">
          <div
            className={`rounded-2xl border p-3 ${classic ? 'bg-amber-50 border-amber-200' : 'bg-rose-50 border-rose-200'}`}
          >
            <p className={`text-sm font-black ${classic ? 'text-amber-900' : 'text-rose-800'}`}>{rule.title}</p>
            <p className="mt-0.5 text-xs font-semibold text-slate-700 leading-snug break-keep">{rule.text}</p>
          </div>
          <ol
            className="bg-white/95 rounded-2xl border border-amber-200 p-2 grid grid-cols-2 md:grid-cols-1 gap-1 content-start"
            aria-label="실시간 순위"
          >
            {rows.map((b) => {
              const id = b.participant.id;
              const out = snap.out[id];
              const isSurvivor = snap.survivor === id;
              const isOut = !!out && !isSurvivor;
              const isSafe = isOut && out.kind === 'safe';
              const isHot = highlightId === id;
              const nearEdge = live && !inFinal && snap.riskId === id && snap.alive > 1;
              let status: React.ReactNode;
              let statusCls = 'text-slate-500';
              if (isSurvivor) {
                status = (
                  <span className="flex items-center gap-0.5">
                    {classic ? (
                      <Crown className="w-3.5 h-3.5 text-amber-500" aria-hidden />
                    ) : (
                      <Target className="w-3.5 h-3.5" aria-hidden />
                    )}
                    당첨
                  </span>
                );
                statusCls = 'text-rose-600';
              } else if (out && !out.outNo) {
                status = '판정';
                statusCls = 'text-slate-400';
              } else if (isOut) {
                status = isSafe ? '탈출' : '탈락';
                statusCls = isSafe ? 'text-emerald-700' : 'text-slate-400';
              } else if (inFinal && snap.safeId === id) {
                status = '당첨 유력';
                statusCls = 'text-rose-600';
              } else if (inFinal) {
                status = '결승';
                statusCls = 'text-slate-700';
              } else if (nearEdge) {
                status = snap.nextKind === 'safe' ? '탈출 직전' : '위험';
                statusCls = snap.nextKind === 'safe' ? 'text-emerald-700' : 'text-rose-600';
              } else {
                status = '링 안';
              }
              return (
                <li
                  key={id}
                  className={`flex items-center gap-2 px-2 py-1.5 rounded-xl text-xs transition-colors ${
                    isHot
                      ? 'bg-rose-100 ring-1 ring-rose-400'
                      : isSafe
                        ? 'bg-emerald-50'
                        : isOut
                          ? 'bg-slate-100'
                          : 'bg-amber-50'
                  }`}
                >
                  <span
                    className={`w-7 text-center font-black tabular-nums ${
                      isSurvivor
                        ? 'text-rose-600'
                        : isSafe
                          ? 'text-emerald-600'
                          : isOut
                            ? 'text-rose-500'
                            : 'text-slate-400'
                    }`}
                  >
                    {out ? `${out.rank}등` : '–'}
                  </span>
                  <span aria-hidden className={isOut && !isSafe ? 'grayscale opacity-50' : ''}>
                    {emojiOf(b.participant)}
                  </span>
                  <span
                    className={`font-bold truncate flex-1 ${isOut && !isSafe ? 'text-slate-400' : 'text-slate-800'}`}
                  >
                    {b.participant.name}
                  </span>
                  <span className={`shrink-0 text-[11px] font-bold ${statusCls}`}>{status}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </GameShell>
  );
};
