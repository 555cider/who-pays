import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { Check, Crown, Hand, HandCoins, Skull, Sparkles, Ticket, X, Zap } from 'lucide-react';
import { GameViewProps } from '../../types';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { useElementWidth, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { Cup, CupKind, CupsEvent, CupsGame, CupsPhase } from './engine';
import { meta } from './meta';
import { cupsSfx } from './sfx';
import { emojiOf } from '../../data/roster';

/** 자동 진행: the screen picks for the player after this many seconds (shorter on a crowded table) */
function autoDelay(g: CupsGame) {
  return g.final ? 1.2 : g.cups.length >= 5 ? 0.4 : 0.6;
}
/** Cup width bounds (px) */
const CUP_MAX = 120;
const FINAL_CUP_MAX = 150;
const CUP_MIN = 44;
/** Player colors of the final duel (first picker, the other) */
const DUEL = [
  { ring: 'ring-amber-400', chip: 'bg-amber-400 text-amber-950', text: 'text-amber-300' },
  { ring: 'ring-sky-400', chip: 'bg-sky-400 text-sky-950', text: 'text-sky-300' },
] as const;

/** Upside-down paper cup (shell-game style) */
const CupShell: React.FC = () => (
  <svg viewBox="0 0 100 110" className="w-full h-full drop-shadow-[0_4px_3px_rgba(120,53,15,0.25)]" aria-hidden>
    <defs>
      <linearGradient id="cups-shell" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#be123c" />
        <stop offset="0.42" stopColor="#fb7185" />
        <stop offset="1" stopColor="#9f1239" />
      </linearGradient>
    </defs>
    <path d="M26 6 H74 L92 100 H8 Z" fill="url(#cups-shell)" />
    <path d="M22.2 26 H77.8 L80.5 40 H19.5 Z" fill="#fff" opacity="0.92" />
    <path d="M18.6 46 H81.4 L82.5 52 H17.5 Z" fill="#fff" opacity="0.6" />
    <ellipse cx="50" cy="6" rx="24" ry="4" fill="#881337" />
    <rect x="4" y="97" width="92" height="9" rx="4.5" fill="#ffe4e6" stroke="#fda4af" strokeWidth="1.5" />
    <text
      x="50"
      y="84"
      textAnchor="middle"
      fontSize="30"
      fontWeight="900"
      fill="#fff"
      opacity="0.9"
      style={{ fontFamily: 'inherit' }}
    >
      ?
    </text>
  </svg>
);

type Content = 'gross' | 'gold' | 'water' | 'empty';

/** What sits under a lifted cup */
function contentOf(special: boolean, kind: CupKind): Content {
  if (special) return kind === 'out' ? 'gross' : 'gold';
  return kind === 'out' ? 'water' : 'empty';
}

const Glass: React.FC = () => (
  <path d="M26 14 H74 L67 78 H33 Z" fill="none" stroke="#94a3b8" strokeWidth="3" strokeLinejoin="round" />
);

const UnderCup: React.FC<{ content: Content }> = ({ content }) => {
  if (content === 'gold') {
    return (
      <svg viewBox="0 0 100 80" className="w-full h-full overflow-visible" aria-hidden>
        <defs>
          <linearGradient id="cups-gold" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#fde68a" />
            <stop offset="0.5" stopColor="#f59e0b" />
            <stop offset="1" stopColor="#b45309" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="40" r="38" fill="#fef3c7" opacity="0.7" />
        <path d="M28 10 H72 Q72 40 50 46 Q28 40 28 10 Z" fill="url(#cups-gold)" stroke="#92400e" strokeWidth="2" />
        <path d="M28 16 Q14 16 18 28 Q22 36 32 36" fill="none" stroke="#d97706" strokeWidth="4" />
        <path d="M72 16 Q86 16 82 28 Q78 36 68 36" fill="none" stroke="#d97706" strokeWidth="4" />
        <rect x="45" y="46" width="10" height="14" fill="#d97706" />
        <rect x="34" y="60" width="32" height="10" rx="3" fill="url(#cups-gold)" stroke="#92400e" strokeWidth="2" />
        <path d="M50 18 l3 6 6 1 -4.5 4 1 6 -5.5 -3 -5.5 3 1 -6 -4.5 -4 6 -1 Z" fill="#fff" opacity="0.9" />
        <path
          d="M14 8 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 Z M86 4 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5 Z"
          fill="#facc15"
        />
      </svg>
    );
  }
  const gross = content === 'gross';
  return (
    <svg viewBox="0 0 100 80" className="w-full h-full" aria-hidden>
      <defs>
        <linearGradient id={`cups-${content}`} x1="0" x2="0" y1="0" y2="1">
          {gross ? (
            <>
              <stop offset="0" stopColor="#84cc16" />
              <stop offset="0.5" stopColor="#4d7c0f" />
              <stop offset="1" stopColor="#713f12" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#bae6fd" />
              <stop offset="1" stopColor="#38bdf8" />
            </>
          )}
        </linearGradient>
      </defs>
      {content !== 'empty' && <path d="M30 26 H70 L66 76 H34 Z" fill={`url(#cups-${content})`} />}
      {gross ? (
        <>
          <circle cx="44" cy="40" r="3.5" fill="#d9f99d" opacity="0.8" />
          <circle cx="56" cy="52" r="2.5" fill="#d9f99d" opacity="0.7" />
          <circle cx="48" cy="64" r="2" fill="#d9f99d" opacity="0.6" />
          <path
            d="M40 22 q4 -8 0 -14 M52 20 q4 -8 0 -14 M62 22 q4 -8 0 -14"
            stroke="#65a30d"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
            opacity="0.75"
          />
        </>
      ) : content === 'water' ? (
        <path d="M38 34 L40 66" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
      ) : (
        <path d="M36 24 L39 70" stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
      )}
      <Glass />
    </svg>
  );
};

/** Countdown ring of a turn (stroke offset driven from the frame loop) */
const TurnRing: React.FC<{
  ringRef: React.RefObject<SVGCircleElement | null>;
  secs: number;
  auto: boolean;
  dark?: boolean;
  big?: boolean;
}> = ({ ringRef, secs, auto, dark, big }) => (
  <div
    className={`relative shrink-0 ${big ? 'w-14 h-14 sm:w-20 sm:h-20' : 'w-12 h-12 sm:w-16 sm:h-16'}`}
    role="timer"
    aria-label={auto ? '자동 선택 중' : `자동 선택까지 ${secs}초`}
  >
    <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90" aria-hidden>
      <circle cx="18" cy="18" r={15.9155} fill="none" stroke={dark ? '#334155' : '#fde68a'} strokeWidth="3.5" />
      <circle
        ref={ringRef}
        cx="18"
        cy="18"
        r={15.9155}
        fill="none"
        stroke={secs <= 1 ? '#e11d48' : '#f59e0b'}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray="100"
        strokeDashoffset="0"
      />
    </svg>
    <span
      className={`absolute inset-0 flex items-center justify-center font-black tabular-nums text-base sm:text-xl ${
        secs <= 1 ? 'text-rose-500' : dark ? 'text-white' : 'text-slate-800'
      }`}
    >
      {auto ? <Zap className="w-4 h-4 sm:w-5 sm:h-5" /> : secs}
    </span>
  </div>
);

interface Snap {
  round: number;
  phase: CupsPhase | 'ready';
  order: string[];
  waiting: string[];
  turnNo: number;
  current: string;
  cups: Cup[];
  alive: number;
  rank: number;
  kind: CupKind;
  final: boolean;
  /** Decided players: rank and how they left */
  exits: Record<string, { rank: number; kind: CupKind | 'last' }>;
  /** ids that opened a plain cup this round */
  missed: string[];
  lastReveal?: { player: string; cup: number; special: boolean };
  forced: boolean;
  last: string;
}

export const CupsView: React.FC<GameViewProps> = ({ participants, targetRank, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const [auto, setAuto] = useState(false);
  const autoRef = useLatest(auto);
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);
  const { byId, nameOf } = usePlayers(participants);
  const [reducedMotion] = useState(prefersReducedMotion);

  const n = participants.length;
  const gameRef = useRef<CupsGame | null>(null);
  if (!gameRef.current) gameRef.current = new CupsGame(participants, targetRank);
  const game = gameRef.current;
  const target = game.targetRank;

  const [snap, setSnap] = useState<Snap>(() => ({
    round: game.round,
    phase: 'ready',
    order: [...game.order],
    waiting: [...game.waiting],
    turnNo: 0,
    current: '',
    cups: game.cups.map((c) => ({ ...c })),
    alive: n,
    rank: game.roundRank,
    kind: game.roundKind,
    final: game.final,
    exits: {},
    missed: [],
    forced: false,
    last: '',
  }));
  const [secs, setSecs] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [lockedId, setLockedId] = useState('');
  const [live, setLive] = useState('');

  const areaRef = useRef<HTMLDivElement>(null);
  const shakeRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<SVGCircleElement>(null);
  const cellRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const moverRefs = useRef<(HTMLDivElement | null)[]>([]);
  const areaW = useElementWidth(areaRef, 640);

  const rankLabel = (r: number) => (r === n && n > 1 ? `꼴등(${r}등)` : `${r}등`);

  /** Frame-loop state that lives across renders */
  const loop = useRef({
    lastUi: 0,
    done: false,
    lastSec: -1,
    lastSwap: -1,
    stopDrum: (() => {}) as () => void,
  }).current;

  // Leaving the screen cuts the drumroll and every delayed note
  useEffect(
    () => () => {
      loop.stopDrum();
      cupsSfx.cancel();
    },
    [loop],
  );

  const sync = (extra: Partial<Snap> = {}) =>
    setSnap((s) => ({
      ...s,
      round: game.round,
      phase: game.phase,
      order: [...game.order],
      waiting: [...game.waiting],
      turnNo: game.turnNo,
      current: game.currentPlayer,
      cups: game.cups.map((c) => ({ ...c })),
      alive: game.alive.length,
      rank: game.roundRank,
      kind: game.roundKind,
      final: game.final,
      ...extra,
    }));

  const impact = (color: 'lime' | 'gold') => {
    const shake = shakeRef.current;
    if (shake && !reducedMotion && color === 'lime') {
      shake.classList.remove('animate-shake');
      void shake.offsetWidth;
      shake.classList.add('animate-shake');
    }
    const flash = flashRef.current;
    if (flash) {
      flash.style.backgroundColor = color === 'lime' ? '#bef264' : '#fde68a';
      flash.animate([{ opacity: reducedMotion ? 0.3 : 0.75 }, { opacity: 0 }], { duration: 550, easing: 'ease-out' });
    }
  };

  const handle = (e: CupsEvent) => {
    if (e.type === 'round') {
      loop.lastSwap = -1;
      if (e.final) sound.playDangerSwap();
      setLive(
        e.final
          ? `마지막 두 잔, ${e.kind === 'safe' ? `황금 컵을 찾으면 ${e.rank}등 통과` : `꽝을 고르면 ${e.rank}등`}`
          : `${e.round}라운드, ${e.kind === 'safe' ? `통과 컵을 찾으면 ${e.rank}등 통과` : `꽝을 고르면 ${e.rank}등 탈락`}`,
      );
      sync({ missed: [], lastReveal: undefined, forced: false });
    } else if (e.type === 'turn') {
      loop.lastSec = -1;
      setLive(`${nameOf(e.player)} 차례, 컵을 고르세요`);
      sync({ forced: false });
    } else if (e.type === 'pick') {
      if (game.final) {
        // both duel cups come out in one update; start the drumroll once
        if (e.forced) {
          loop.stopDrum();
          loop.stopDrum = sound.playDrumroll(game.phaseLength / (fastRef.current ? 2 : 1));
          setLive('두 잔을 동시에 엽니다');
        } else cupsSfx.pop();
      } else cupsSfx.pop();
      sync({ forced: e.forced && !game.final });
    } else if (e.type === 'reveal') {
      if (e.special) {
        if (game.roundKind === 'out') {
          cupsSfx.bust();
          impact('lime');
        } else {
          cupsSfx.golden();
          impact('gold');
        }
      } else if (!game.final) {
        if (game.roundKind === 'out') {
          cupsSfx.safe();
          setLive(`${nameOf(e.player)} 무사`);
        } else {
          cupsSfx.empty();
          setLive(`${nameOf(e.player)} 빈 컵`);
        }
      }
      setSnap((s) => ({
        ...s,
        phase: game.phase,
        cups: game.cups.map((c) => ({ ...c })),
        lastReveal:
          e.special || !s.lastReveal?.special ? { player: e.player, cup: e.cup, special: e.special } : s.lastReveal,
        missed: e.special ? s.missed : [...s.missed, e.player],
      }));
    } else if (e.type === 'exit') {
      loop.stopDrum();
      const exits: Snap['exits'] = { [e.player]: { rank: e.rank, kind: e.kind } };
      if (game.last) {
        exits[game.last] = { rank: game.targetRank, kind: 'last' };
        setLockedId(game.last);
        later(() => sound.playBusted(), 900);
      }
      setLive(
        e.kind === 'safe'
          ? `${nameOf(e.player)} ${e.rank}등 통과` +
              (game.last ? `, ${nameOf(game.last)} ${game.targetRank}등 당첨` : '')
          : `${nameOf(e.player)} 꽝, ${e.rank}등 탈락` +
              (game.last ? `, ${nameOf(game.last)} ${game.targetRank}등 당첨` : ''),
      );
      if (e.kind === 'safe') {
        later(() => {
          try {
            confetti({
              disableForReducedMotion: true,
              particleCount: game.final ? 120 : 40,
              spread: 70,
              origin: { y: 0.55 },
              colors: ['#facc15', '#f59e0b', '#fde68a', '#ffffff'],
            });
          } catch {
            // ignore
          }
        }, 120);
      }
      setSnap((s) => ({
        ...s,
        phase: game.phase,
        alive: game.alive.length,
        exits: { ...s.exits, ...exits },
        last: game.last,
      }));
    } else if (e.type === 'finish') {
      loop.done = true;
      loop.stopDrum();
      if (e.last) {
        setLockedId(e.last);
        setSnap((s) => ({
          ...s,
          phase: 'done',
          current: '',
          last: e.last,
          exits: { ...s.exits, [e.last]: { rank: e.rank, kind: 'last' } },
        }));
      } else setSnap((s) => ({ ...s, phase: 'done', current: '' }));
      later(() => onFinishRef.current(game.results()), n > 1 ? 1600 : 2200);
    }
  };

  /** Shuffle swaps, and the trembling duel cups during the drumroll */
  const drawMovers = () => {
    const movers = moverRefs.current;
    const reset = (m: HTMLDivElement) => {
      if (m.style.transform) {
        m.style.transform = '';
        m.style.zIndex = '';
      }
    };
    if (game.phase === 'lift' && game.final && startedRef.current && !reducedMotion) {
      const p = game.phaseT;
      const amp = 1 + p * p * 5;
      const t = performance.now() / 1000;
      movers.forEach((m, i) => {
        if (!m) return;
        if (i !== game.activeCup && i !== game.pairCup) return reset(m);
        const ph = i * 1.7;
        const dx = Math.sin(t * 38 + ph) * amp;
        const rot = Math.sin(t * 31 + ph) * amp * 0.6;
        const up = -p * p * 14;
        m.style.transform = `translate(${dx}px, ${up}px) rotate(${rot}deg)`;
      });
      return;
    }
    const active = game.phase === 'shuffle' && startedRef.current && !reducedMotion;
    if (!active) {
      for (const m of movers) if (m) reset(m);
      return;
    }
    const swaps = game.swaps;
    const tt = game.phaseT * swaps.length;
    const k = Math.min(swaps.length - 1, Math.floor(tt));
    const u = tt - k;
    if (k !== loop.lastSwap) {
      loop.lastSwap = k;
      cupsSfx.swish(k);
    }
    const [a, b] = swaps[k] ?? [0, 0];
    const ca = cellRefs.current[a];
    const cb = cellRefs.current[b];
    movers.forEach((m, i) => {
      if (!m) return;
      if ((i !== a && i !== b) || !ca || !cb) return reset(m);
      const from = i === a ? ca : cb;
      const to = i === a ? cb : ca;
      const dx = to.offsetLeft - from.offsetLeft;
      const dy = to.offsetTop - from.offsetTop;
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const arc = Math.sin(Math.PI * u) * from.offsetWidth * 0.28 * (i === a ? -1 : 0.5);
      m.style.transform = `translate(${dx * e}px, ${dy * e + arc}px)`;
      m.style.zIndex = i === a ? '3' : '2';
    });
  };

  useGameLoop((dt, ts) => {
    const speed = fastRef.current ? 2 : 1;
    if (startedRef.current && !loop.done) {
      if (autoRef.current && game.phase === 'turn' && game.turnElapsed >= autoDelay(game)) game.autoPick();
      // 2배속 speeds up the show, not the time a person has to pick a cup
      for (const e of game.update(game.phase === 'turn' ? dt : dt * speed)) handle(e);
      if (game.phase === 'turn') {
        const limit = autoRef.current ? autoDelay(game) : game.turnTime;
        const share = Math.max(0, 1 - game.turnElapsed / limit);
        const ring = ringRef.current;
        if (ring) ring.style.strokeDashoffset = String((1 - share) * 100);
        const sec = Math.ceil(Math.max(0, limit - game.turnElapsed));
        if (sec !== loop.lastSec) {
          loop.lastSec = sec;
          setSecs(sec);
          if (!autoRef.current && sec > 0 && sec <= 2) cupsSfx.tick(sec === 1);
        }
      }
      if (ts - loop.lastUi > 100 || loop.done) {
        loop.lastUi = ts;
        setElapsed(game.elapsed);
      }
    }
    drawMovers();
  }, true);

  // ---- input ----
  const tryPick = (i: number) => {
    if (!startedRef.current || game.phase !== 'turn') return;
    game.pick(game.currentPlayer, i);
  };

  const onGridKey = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(ev.key)) return;
    const cells = cellRefs.current;
    const open = snap.cups.filter((c) => !c.opened).map((c) => c.index);
    if (!open.length) return;
    ev.preventDefault();
    const at = cells.findIndex((c) => c === document.activeElement);
    let next: number;
    if (ev.key === 'Home') next = open[0];
    else if (ev.key === 'End') next = open[open.length - 1];
    else if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') next = open.find((i) => i > at) ?? open[0];
    else next = [...open].reverse().find((i) => i < at) ?? open[open.length - 1];
    cells[next]?.focus();
  };

  // ---- derived UI ----
  const pOf = (id: string) => byId.get(id);
  const decided = Object.values(snap.exits).filter((x) => x.kind !== 'last').length;
  const roundsLeft = Math.max(0, game.totalRounds - decided);
  const reveal = snap.lastReveal;
  const found = !!reveal?.special;
  const picking = snap.phase === 'turn' || snap.phase === 'lift' || (snap.phase === 'reveal' && !found);
  const isSafe = snap.kind === 'safe';
  const finalOn = started && snap.final && n >= 2;

  let danger: React.ReactNode = null;
  if (lockedId) {
    danger = <DangerPill locked label={`${target}등 당첨:`} name={nameOf(lockedId)} />;
  } else if (finalOn) {
    danger = (
      <DangerPill locked={false} pulse label={`${target}등 결정전:`} name={snap.order.map(nameOf).join(' vs ')} />
    );
  } else if (n > 1 && roundsLeft > 0) {
    danger = (
      <div className="px-3 py-1 rounded-full text-xs font-bold border bg-rose-50 text-rose-800 border-rose-200 whitespace-nowrap">
        {target}등 결정까지 <span className="font-black tabular-nums">{roundsLeft}</span>판
      </div>
    );
  }

  // cups geometry: one row (at most MAX_CUPS cups)
  const m = snap.cups.length;
  const narrow = areaW < 520;
  const tablePad = narrow ? 16 : 40;
  const duelSide = finalOn && !narrow ? 340 : 0; // two player cards beside the duel cups
  const gridW = Math.max(120, areaW - tablePad - duelSide);
  const cols = Math.max(1, m);
  const gap = narrow ? 6 : finalOn ? 28 : 16;
  const cupMax = finalOn ? (narrow ? CUP_MAX : FINAL_CUP_MAX) : CUP_MAX;
  const cupW = Math.max(CUP_MIN, Math.min(cupMax, Math.floor((gridW - gap * (cols - 1)) / cols)));
  const shellH = Math.round(cupW * 1.1);
  const liftH = Math.round(cupW * 0.6);

  const cur = snap.current;
  const curP = pOf(cur);
  const lastP = pOf(snap.last);

  const mission = isSafe
    ? { short: '통과 컵', goal: `찾으면 ${snap.rank}등 통과`, title: '이번 판은 통과 컵을 찾으세요' }
    : { short: '꽝 컵', goal: `고르면 ${snap.rank}등 탈락`, title: '이번 판은 꽝을 피하세요' };

  const banner = (() => {
    if (snap.phase === 'done' && lastP) {
      return {
        who: lastP,
        title: n > 1 ? `${lastP.name} ${target}등` : `${lastP.name} 1등`,
        sub: n > 1 ? (target === 1 ? '끝까지 꽝을 피했습니다' : '끝까지 통과하지 못했습니다') : '참가자가 한 명입니다',
        tone: 'done' as const,
      };
    }
    if (!started || snap.phase === 'ready')
      return {
        who: undefined,
        title: '컵을 놓는 중',
        sub: n > 1 ? `${mission.title} · ${mission.goal}` : '',
        tone: 'idle' as const,
      };
    if (snap.phase === 'shuffle')
      return {
        who: undefined,
        title: mission.title,
        sub: `${snap.round}라운드 · 컵 ${m}개 중 ${mission.short} 1개 · ${mission.goal}`,
        tone: isSafe ? ('mission-safe' as const) : ('mission-out' as const),
      };
    if (reveal && snap.phase === 'reveal') {
      const p = pOf(reveal.player)!;
      if (found && !isSafe)
        return {
          who: p,
          title: `${p.name} 꽝!`,
          sub: `${snap.rank}등 탈락 · 다음 판은 컵 ${Math.min(6, snap.alive)}개`,
          tone: 'bust' as const,
        };
      if (found)
        return {
          who: p,
          title: `${p.name} ${snap.rank}등 통과!`,
          sub: '황금 컵 발견, 탈출 성공',
          tone: 'gold' as const,
        };
      if (!isSafe) return { who: p, title: `${p.name} 무사`, sub: '휴, 꽝이 아니었습니다', tone: 'miss' as const };
      return { who: p, title: `${p.name} 빈 컵`, sub: '아쉽다, 다음 사람', tone: 'miss' as const };
    }
    if (snap.phase === 'lift' && curP)
      return { who: curP, title: `${curP.name}…`, sub: '두근두근', tone: 'turn' as const };
    if (curP)
      return {
        who: curP,
        title: `${curP.name} 차례`,
        sub: snap.forced
          ? `남은 컵이 하나뿐, ${mission.short} 확정`
          : isSafe
            ? '황금 컵을 찾으면 바로 통과'
            : '꽝만 피하면 무사',
        tone: 'turn' as const,
      };
    return { who: undefined, title: '', sub: '', tone: 'idle' as const };
  })();

  // live ranking: alive first (seat order), then decided (best rank first)
  const rows = [...game.players].sort((a, b) => {
    const ra = snap.exits[a.participant.id]?.rank ?? 0;
    const rb = snap.exits[b.participant.id]?.rank ?? 0;
    if (!ra && !rb) return a.seat - b.seat;
    if (!ra) return -1;
    if (!rb) return 1;
    return ra - rb;
  });

  const showRing = snap.phase === 'turn' && started && !snap.forced;
  const charSize: 'md' | 'lg' = narrow ? 'md' : 'lg';

  const renderCup = (c: Cup, i: number) => {
    const canPick = started && snap.phase === 'turn' && !c.opened && !snap.forced;
    const opener = c.openedBy ?? '';
    const duelIdx = finalOn ? snap.order.indexOf(opener) : -1;
    const state =
      c.special === undefined ? '여는 중' : c.special ? (isSafe ? '통과 컵' : '꽝') : isSafe ? '빈 컵' : '무사';
    const label = c.opened ? `${i + 1}번 컵, ${nameOf(opener)} ${state}` : `${i + 1}번 컵`;
    const revealed = c.opened && c.special !== undefined;
    return (
      <button
        key={i}
        ref={(el) => {
          cellRefs.current[i] = el;
        }}
        type="button"
        aria-label={label}
        aria-disabled={!canPick}
        onClick={() => canPick && tryPick(i)}
        className={`group relative flex flex-col items-center rounded-xl outline-none focus-visible:ring-4 focus-visible:ring-sky-400 ${
          canPick ? 'cursor-pointer' : 'cursor-default'
        }`}
        style={{ width: cupW, minHeight: 44 }}
      >
        <div className="relative w-full" style={{ height: shellH + liftH }}>
          {revealed && (
            <div
              className={`absolute left-[8%] right-[8%] bottom-0 ${c.special ? 'animate-pop-in' : ''}`}
              style={{ height: Math.round(cupW * 0.68) }}
            >
              <UnderCup content={contentOf(!!c.special, snap.kind)} />
            </div>
          )}
          <div
            ref={(el) => {
              moverRefs.current[i] = el;
            }}
            className="absolute inset-x-0 bottom-0 will-change-transform"
            style={{ height: shellH }}
          >
            <div
              className={`w-full h-full transition-transform ease-out motion-reduce:transition-none ${finalOn ? 'duration-700' : 'duration-300'} ${
                canPick ? 'group-hover:-translate-y-1.5 group-active:translate-y-0' : ''
              } ${revealed ? 'opacity-90' : ''}`}
              style={
                revealed || (c.opened && !finalOn)
                  ? { transform: `translateY(${-liftH}px) rotate(-14deg) scale(0.8)` }
                  : undefined
              }
            >
              <CupShell />
            </div>
          </div>
        </div>
        <span
          className={`mt-0.5 h-5 max-w-full truncate px-1.5 rounded text-[11px] sm:text-xs font-bold leading-5 ${
            duelIdx >= 0
              ? DUEL[duelIdx].chip
              : c.opened
                ? c.special
                  ? isSafe
                    ? 'bg-amber-400 text-amber-950'
                    : 'bg-lime-600 text-white'
                  : c.special === false
                    ? 'bg-white text-slate-600'
                    : 'bg-white text-slate-700'
                : finalOn
                  ? 'text-slate-400 tabular-nums'
                  : 'text-amber-800/70 tabular-nums'
          }`}
        >
          {c.opened ? nameOf(opener) : i + 1}
        </span>
      </button>
    );
  };

  const cupsGrid = (
    <div
      role="group"
      aria-label="컵"
      onKeyDown={onGridKey}
      className="relative grid justify-center"
      style={{ gridTemplateColumns: `repeat(${cols}, ${cupW}px)`, columnGap: gap }}
    >
      {snap.cups.map(renderCup)}
    </div>
  );

  // ---- final duel ----
  const duelCard = (id: string, idx: number) => {
    const p = pOf(id);
    if (!p) return null;
    const ex = snap.exits[id];
    const isCur = snap.phase === 'turn' && id === cur;
    const status = ex
      ? ex.kind === 'last'
        ? {
            text: `${target}등 당첨`,
            cls: 'bg-rose-600 text-white',
            icon: <HandCoins className="w-4 h-4" aria-hidden />,
          }
        : ex.kind === 'safe'
          ? {
              text: `${ex.rank}등 통과`,
              cls: 'bg-amber-400 text-amber-950',
              icon: <Ticket className="w-4 h-4" aria-hidden />,
            }
          : {
              text: `${ex.rank}등 꽝`,
              cls: 'bg-lime-500 text-lime-950',
              icon: <Skull className="w-4 h-4" aria-hidden />,
            }
      : isCur
        ? { text: '선택 중', cls: DUEL[idx].chip, icon: <Hand className="w-4 h-4" aria-hidden /> }
        : snap.phase === 'lift'
          ? { text: '두근두근', cls: 'bg-white/15 text-white', icon: null }
          : { text: idx === 0 ? '먼저 선택' : '남은 컵', cls: 'bg-white/10 text-slate-200', icon: null };
    const lost = ex?.kind === 'last' || ex?.kind === 'out';
    return (
      <div
        className={`flex flex-col items-center gap-1.5 sm:gap-2 min-w-0 ${idx === 0 ? 'order-1' : 'order-2 sm:order-3'}`}
      >
        <div
          className={`rounded-full ring-4 ${DUEL[idx].ring} ${isCur ? 'ring-offset-4 ring-offset-slate-900' : ''} bg-white/10 p-1 sm:p-2 transition-transform motion-reduce:transition-none ${
            ex?.kind === 'safe' ? 'scale-105' : ''
          } ${lost && ex?.kind !== 'last' ? 'grayscale-[0.5]' : ''}`}
        >
          <div className={narrow ? '' : 'scale-125 m-2'}>
            <MemberCharacter
              participant={p}
              size={charSize}
              isWinner={ex?.kind === 'safe'}
              isRunning={isCur || snap.phase === 'lift'}
              mood={
                ex?.kind === 'safe' ? 'happy' : ex?.kind === 'last' ? 'sweat' : ex?.kind === 'out' ? 'shock' : 'normal'
              }
              showDust={false}
            />
          </div>
        </div>
        <div className={`text-base sm:text-2xl font-black truncate max-w-full ${DUEL[idx].text}`}>{p.name}</div>
        <div
          key={status.text}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs sm:text-sm font-black whitespace-nowrap animate-pop-in ${status.cls} ${
            ex?.kind === 'last' ? 'animate-pulse' : ''
          }`}
        >
          {status.icon}
          {status.text}
        </div>
      </div>
    );
  };

  const finalCaption = isSafe
    ? `황금 컵을 찾으면 ${snap.rank}등 통과 · 남으면 ${rankLabel(target)}`
    : `꽝을 고르면 ${snap.rank}등 · 피하면 ${target}등`;
  const finalLine = (() => {
    if (snap.phase === 'shuffle' || snap.phase === 'ready') return '컵을 섞는 중…';
    if (snap.phase === 'turn' && curP) {
      const other = snap.order.find((id) => id !== cur);
      return `${curP.name}, 컵을 고르세요 · 남은 컵은 ${nameOf(other ?? '')}`;
    }
    if (snap.phase === 'lift') return '두 잔을 동시에 엽니다…';
    if (found && reveal) {
      const f = nameOf(reveal.player);
      return isSafe ? `${f} 황금 컵! ${snap.rank}등 통과` : `${f} 꽝! ${snap.rank}등`;
    }
    return '';
  })();

  return (
    <GameShell
      game={meta}
      count={count}
      goText={n > 1 ? (game.roundKind === 'safe' ? '통과 컵을 찾으세요!' : '꽝을 피하세요!') : '컵을 고르세요!'}
      elapsed={elapsed}
      remaining={{ left: snap.alive, total: n }}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        <>
          <button
            type="button"
            onClick={() => setAuto((a) => !a)}
            aria-pressed={auto}
            aria-label="자동 진행"
            title="차례마다 기다리지 않고 바로 무작위로 고릅니다"
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
              auto
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">자동 진행</span>
            <span className="sm:hidden">자동</span>
          </button>
        </>
      }
      danger={danger}
    >
      <div className="flex flex-col md:flex-row gap-3 flex-1 items-stretch md:items-start md:justify-center">
        <div ref={shakeRef} className="w-full md:flex-1 md:max-w-4xl min-w-0">
          <div
            ref={areaRef}
            className={`relative rounded-[2rem] border-2 shadow-inner overflow-hidden p-2 sm:p-4 transition-colors duration-700 motion-reduce:transition-none ${
              finalOn ? 'bg-slate-900 border-slate-700' : 'bg-amber-100/60 border-amber-300/80'
            }`}
          >
            {finalOn ? (
              <div className="relative">
                {/* spotlight */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: 'radial-gradient(ellipse 55% 70% at 50% 60%, rgba(253,230,138,0.22), transparent 70%)',
                  }}
                  aria-hidden
                />
                <div className="relative text-center pt-1 sm:pt-2">
                  <div
                    key="final-title"
                    className="inline-flex items-center gap-2 text-3xl sm:text-5xl font-black text-amber-300 animate-pop-in drop-shadow-[0_3px_0_rgba(0,0,0,0.4)]"
                  >
                    <Sparkles className="w-7 h-7 sm:w-10 sm:h-10" aria-hidden />
                    마지막 두 잔!
                    <Sparkles className="w-7 h-7 sm:w-10 sm:h-10" aria-hidden />
                  </div>
                  <p className="mt-1 text-sm sm:text-lg font-bold text-slate-200 break-keep">{finalCaption}</p>
                </div>
                <div className="relative mt-3 sm:mt-5 grid grid-cols-2 sm:grid-cols-[1fr_auto_1fr] items-center gap-x-3 gap-y-3 sm:gap-6">
                  {snap.order[0] && duelCard(snap.order[0], 0)}
                  <div className="col-span-2 sm:col-span-1 order-3 sm:order-2 flex flex-col items-center">
                    <div className="rounded-3xl bg-gradient-to-b from-amber-900/40 to-amber-950/60 border-2 border-amber-700/50 px-3 pt-2 pb-2 sm:px-6 sm:pt-4">
                      {cupsGrid}
                    </div>
                  </div>
                  {snap.order[1] && duelCard(snap.order[1], 1)}
                </div>
                <div className="relative mt-3 sm:mt-4 flex items-center justify-center gap-3 min-h-[56px] sm:min-h-[80px]">
                  {showRing && <TurnRing ringRef={ringRef} secs={secs} auto={auto} dark big />}
                  <p
                    key={finalLine}
                    className={`text-lg sm:text-3xl font-black break-keep text-center animate-pop-in ${
                      found ? (isSafe ? 'text-amber-300' : 'text-lime-300') : 'text-white'
                    }`}
                  >
                    {finalLine}
                  </p>
                </div>
                {lastP && (
                  <div className="relative mt-1 mb-1 flex justify-center">
                    <div
                      key="final-lock"
                      className="animate-pop-in flex items-center gap-2 px-4 py-2 rounded-2xl bg-rose-600 text-white text-lg sm:text-2xl font-black shadow-lg border-2 border-rose-300"
                    >
                      <HandCoins className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden />
                      {lastP.name} {rankLabel(target)} 당첨
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* turn banner */}
                <div
                  className={`relative flex items-center gap-3 sm:gap-4 rounded-2xl px-3 py-2 sm:px-4 min-h-[72px] sm:min-h-[96px] border transition-colors ${
                    banner.tone === 'bust'
                      ? 'bg-lime-100 border-lime-400'
                      : banner.tone === 'gold' || banner.tone === 'mission-safe'
                        ? 'bg-amber-50 border-amber-400'
                        : banner.tone === 'mission-out'
                          ? 'bg-lime-50 border-lime-300'
                          : banner.tone === 'done'
                            ? 'bg-rose-50 border-rose-400'
                            : 'bg-white/90 border-amber-200'
                  }`}
                >
                  {banner.who ? (
                    <div
                      className={`relative shrink-0 rounded-full ${banner.tone === 'done' ? 'ring-4 ring-rose-400' : ''} ${banner.tone === 'bust' ? 'grayscale-[0.4]' : ''}`}
                    >
                      <MemberCharacter
                        participant={banner.who}
                        size={charSize}
                        isWinner={banner.tone === 'gold'}
                        mood={
                          banner.tone === 'gold'
                            ? 'happy'
                            : banner.tone === 'bust'
                              ? 'shock'
                              : banner.tone === 'done'
                                ? 'sweat'
                                : 'normal'
                        }
                        isRunning={banner.tone === 'turn'}
                        showDust={false}
                      />
                    </div>
                  ) : (
                    <div
                      className={`shrink-0 w-14 h-14 sm:w-20 sm:h-20 rounded-full flex items-center justify-center ${
                        banner.tone === 'mission-out' ? 'bg-lime-200 text-lime-800' : 'bg-amber-200/80 text-amber-700'
                      }`}
                      aria-hidden
                    >
                      {banner.tone === 'mission-out' ? (
                        <Skull className="w-8 h-8 sm:w-10 sm:h-10" />
                      ) : (
                        <Ticket className="w-8 h-8 sm:w-10 sm:h-10" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div
                      key={banner.title}
                      className={`text-lg sm:text-2xl font-black leading-tight break-keep animate-pop-in ${
                        banner.tone === 'bust'
                          ? 'text-lime-800'
                          : banner.tone === 'gold'
                            ? 'text-amber-700'
                            : 'text-slate-900'
                      }`}
                    >
                      {banner.title}
                    </div>
                    <div className="mt-0.5 text-xs sm:text-sm font-bold text-slate-500 break-keep">{banner.sub}</div>
                  </div>
                  {showRing && <TurnRing ringRef={ringRef} secs={secs} auto={auto} />}
                </div>

                {/* mission + round order */}
                {snap.round > 0 && snap.phase !== 'done' && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <div
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs sm:text-sm font-black border ${
                        isSafe
                          ? 'bg-amber-300 text-amber-950 border-amber-400'
                          : 'bg-lime-200 text-lime-900 border-lime-400'
                      }`}
                    >
                      {isSafe ? <Ticket className="w-4 h-4" aria-hidden /> : <Skull className="w-4 h-4" aria-hidden />}
                      <span>
                        {snap.round}/{game.totalRounds}판 · {mission.short}
                      </span>
                      <span className="font-bold opacity-80">{mission.goal}</span>
                    </div>
                    <ol className="flex flex-wrap items-center gap-1" aria-label={`${snap.round}라운드 순서`}>
                      {snap.order.map((id, i) => {
                        const p = pOf(id)!;
                        const missed = snap.missed.includes(id);
                        const isCur = id === cur && picking;
                        const finder = found && reveal?.player === id;
                        return (
                          <li
                            key={id}
                            title={`${i + 1}. ${p.name}`}
                            aria-label={`${i + 1}번째 ${p.name}${missed ? (isSafe ? ' 빈 컵' : ' 무사') : finder ? (isSafe ? ' 통과' : ' 꽝') : isCur ? ' 차례' : ''}`}
                            className={`relative w-7 h-7 rounded-full flex items-center justify-center text-sm border transition-all motion-reduce:transition-none ${
                              finder
                                ? isSafe
                                  ? 'bg-amber-300 border-amber-500'
                                  : 'bg-lime-200 border-lime-500'
                                : missed
                                  ? 'bg-white border-slate-200 opacity-50'
                                  : isCur
                                    ? 'bg-amber-100 border-amber-500 ring-2 ring-amber-400 scale-110'
                                    : 'bg-white border-amber-200'
                            }`}
                          >
                            <span aria-hidden>{emojiOf(p)}</span>
                            {missed &&
                              (isSafe ? (
                                <X
                                  className="absolute -bottom-1 -right-1 w-3.5 h-3.5 p-px rounded-full bg-slate-400 text-white"
                                  aria-hidden
                                />
                              ) : (
                                <Check
                                  className="absolute -bottom-1 -right-1 w-3.5 h-3.5 p-px rounded-full bg-emerald-500 text-white"
                                  aria-hidden
                                />
                              ))}
                          </li>
                        );
                      })}
                    </ol>
                    {snap.waiting.length > 0 && (
                      <span className="text-[11px] sm:text-xs font-bold text-amber-800/80">
                        이번 판 대기 {snap.waiting.length}명
                      </span>
                    )}
                  </div>
                )}

                {/* table */}
                <div className="mt-2 rounded-2xl bg-gradient-to-b from-amber-50 to-orange-100 border-4 border-amber-200/80 px-1 pt-2 pb-2 sm:px-4 sm:pt-3">
                  {cupsGrid}
                  {m === 0 && (
                    <div className="py-6 text-center text-sm font-bold text-amber-800">
                      <Crown className="w-8 h-8 mx-auto text-amber-500" aria-hidden />
                      혼자라 컵 없이 1등입니다
                    </div>
                  )}
                  <p className="mt-1 min-h-4 flex items-center justify-center gap-1 text-[11px] sm:text-xs font-bold text-amber-800/80">
                    {started && snap.phase === 'turn' && !snap.forced && !auto && cur && (
                      <>
                        <Hand className="w-3.5 h-3.5" aria-hidden />
                        {nameOf(cur)} 대신 눌러도 됩니다 · 시간이 지나면 자동 선택
                      </>
                    )}
                  </p>
                </div>
              </>
            )}

            <div ref={flashRef} className="absolute inset-0 opacity-0 pointer-events-none z-20" />
            {found && snap.phase === 'reveal' && !finalOn && (
              <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none" aria-hidden>
                <div
                  key={`stamp-${snap.round}`}
                  className={`animate-pop-in -rotate-6 px-5 py-2 rounded-2xl text-5xl sm:text-7xl font-black shadow-xl border-4 border-white ${
                    isSafe ? 'bg-amber-400 text-amber-950' : 'bg-lime-600 text-white'
                  }`}
                >
                  {isSafe ? '통과!' : '꽝!'}
                </div>
              </div>
            )}
          </div>
        </div>

        <ol
          className={`w-full md:w-60 shrink-0 bg-white/95 rounded-2xl border border-amber-200 p-2 grid grid-cols-2 md:grid-cols-1 gap-1 content-start transition-opacity duration-500 motion-reduce:transition-none ${
            finalOn && !lockedId ? 'opacity-40' : ''
          }`}
          aria-label="실시간 순위"
        >
          {rows.map((p) => {
            const id = p.participant.id;
            const ex = snap.exits[id];
            const isLocked = lockedId === id;
            const isCur = !ex && id === cur && (finalOn ? snap.phase === 'turn' : picking);
            const status = isLocked
              ? { text: '당첨', cls: 'text-rose-600', icon: <HandCoins className="w-3 h-3" aria-hidden /> }
              : ex?.kind === 'safe'
                ? { text: '통과', cls: 'text-emerald-700', icon: <Ticket className="w-3 h-3" aria-hidden /> }
                : ex?.kind === 'out'
                  ? { text: '탈락', cls: 'text-slate-400', icon: <Skull className="w-3 h-3" aria-hidden /> }
                  : isCur
                    ? { text: '차례', cls: 'text-amber-700', icon: null }
                    : { text: '대기', cls: 'text-slate-500', icon: null };
            const dim = ex?.kind === 'out';
            return (
              <li
                key={id}
                className={`flex items-center gap-2 px-2 py-1.5 rounded-xl text-xs transition-colors ${
                  isLocked
                    ? 'bg-rose-100 ring-1 ring-rose-400'
                    : ex?.kind === 'safe'
                      ? 'bg-amber-50'
                      : dim
                        ? 'bg-slate-100'
                        : isCur
                          ? 'bg-amber-100'
                          : 'bg-white'
                }`}
              >
                <span
                  className={`w-7 text-center font-black tabular-nums ${isLocked ? 'text-rose-600' : ex ? 'text-slate-700' : 'text-slate-300'}`}
                >
                  {ex ? `${ex.rank}등` : '–'}
                </span>
                <span aria-hidden className={dim ? 'grayscale opacity-50' : ''}>
                  {emojiOf(p.participant)}
                </span>
                <span className={`font-bold truncate flex-1 ${dim ? 'text-slate-400' : 'text-slate-800'}`}>
                  {p.participant.name}
                </span>
                <span className={`shrink-0 flex items-center gap-0.5 text-[11px] font-bold ${status.cls}`}>
                  {status.icon}
                  {status.text}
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
