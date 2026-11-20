import React, { useEffect, useRef, useState } from 'react';
import { Bomb, Crown, DoorOpen, Skull, Users } from 'lucide-react';
import { GameViewProps, Participant } from '../../types';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useElementWidth, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { BRINK, BombEvent, BombGame, DUEL_INTRO, RoundKind } from './engine';
import { meta } from './meta';
import { bombSfx } from './sfx';
import { emojiOf } from '../../data/roster';
import { rankWord } from '../../data/betItems';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';

/** Seat ring radius as a share of the board width */
const SEAT_R = 0.4;
/** Where the bomb rests on the table between hops */
const REST = { x: 0.5, y: 0.35 };
/** Delay from the decision to the result screen (ms) */
const RESULT_DELAY = 3200;

function seatPoint(seat: number, n: number, r: number) {
  const a = -Math.PI / 2 + (seat / Math.max(1, n)) * Math.PI * 2;
  return { x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r };
}

/** 💥 at a seat. `big` = the deciding blast: slow swell, then burst (slow motion). */
const Boom: React.FC<{ x: number; y: number; big?: boolean }> = ({ x, y, big }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduce = prefersReducedMotion();
    const T = 'translate(-50%, -50%)';
    const frames: Keyframe[] = reduce
      ? [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
      : big
        ? [
            { opacity: 0, transform: `${T} scale(0.2) rotate(-25deg)` },
            { opacity: 1, transform: `${T} scale(0.8) rotate(-8deg)`, offset: 0.35 },
            { opacity: 1, transform: `${T} scale(1.9) rotate(6deg)`, offset: 0.5 },
            { opacity: 1, transform: `${T} scale(1.6) rotate(0deg)`, offset: 0.8 },
            { opacity: 0, transform: `${T} scale(2.2) rotate(0deg)` },
          ]
        : [
            { opacity: 0, transform: `${T} scale(0.3) rotate(-20deg)` },
            { opacity: 1, transform: `${T} scale(1.25) rotate(8deg)`, offset: 0.18 },
            { opacity: 1, transform: `${T} scale(1) rotate(0deg)`, offset: 0.6 },
            { opacity: 0, transform: `${T} scale(1.4) rotate(0deg)` },
          ];
    const anim = ref.current?.animate(frames, {
      duration: big ? 2400 : 1100,
      easing: big ? 'cubic-bezier(.2,.7,.2,1)' : 'ease-out',
      fill: 'forwards',
    });
    return () => anim?.cancel();
  }, [big]);
  return (
    <div
      ref={ref}
      className={`absolute z-40 pointer-events-none leading-none ${big ? 'text-7xl sm:text-9xl' : 'text-6xl sm:text-8xl'}`}
      style={{ left: `${x * 100}%`, top: `${y * 100}%`, transform: 'translate(-50%, -50%)', opacity: 0 }}
      aria-hidden
    >
      💥
    </div>
  );
};

/** Character that just escaped: runs outward from the table, then rests a little outside its seat */
const Escapee: React.FC<{ participant: Participant; size: 'sm' | 'md' | 'lg'; dx: number; dy: number }> = ({
  participant,
  size,
  dx,
  dy,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [running, setRunning] = useState(() => !prefersReducedMotion());
  useEffect(() => {
    const reduce = prefersReducedMotion();
    const stop = setTimeout(() => setRunning(false), 900);
    const anim = reduce
      ? undefined
      : ref.current?.animate(
          [
            { transform: 'translate(0, 0) scale(1)', opacity: 1 },
            { transform: `translate(${dx * 1.8}px, ${dy * 1.8}px) scale(0.9)`, opacity: 0.9, offset: 0.55 },
            { transform: `translate(${dx}px, ${dy}px) scale(0.92)`, opacity: 0.7 },
          ],
          { duration: 900, easing: 'ease-out' },
        );
    return () => {
      clearTimeout(stop);
      anim?.cancel();
    };
  }, [dx, dy]);
  return (
    <div ref={ref} style={{ transform: `translate(${dx}px, ${dy}px) scale(0.92)`, opacity: 0.7 }}>
      <MemberCharacter participant={participant} size={size} isRunning={running} showDust={running} mood="happy" />
    </div>
  );
};

interface ExitInfo {
  rank: number;
  exit: 'out' | 'safe' | 'target';
}

interface Snapshot {
  round: number;
  kind: RoundKind;
  holder: string;
  alive: number;
  out: Record<string, ExitInfo>;
  /** Latest non-final leave, for the centre caption */
  last?: { id: string; rank: number; kind: 'out' | 'safe' };
  /** Duel fuse ran out on this player */
  brinkHolder: string;
  /** The last two (spotlight) */
  duel: string[];
  targetId: string;
  boom?: { id: string; key: number; big: boolean };
}

interface Caption {
  icon: React.ReactNode;
  title: string;
  sub: string;
  tone: 'idle' | 'safe' | 'out' | 'duel' | 'target' | 'crown';
}

export const BombView: React.FC<GameViewProps> = ({ participants, targetRank, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);
  const { nameOf } = usePlayers(participants);

  const n = participants.length;
  const gameRef = useRef<BombGame | null>(null);
  if (!gameRef.current) gameRef.current = new BombGame(participants, targetRank);
  const game = gameRef.current;
  const target = game.targetRank;
  const targetLabel = rankWord(target, n);
  const seatOf = useRef(new Map(game.players.map((p) => [p.participant.id, p.seat]))).current;

  const [snap, setSnap] = useState<Snapshot>({
    round: 0,
    kind: 'blast',
    holder: '',
    alive: n,
    out: {},
    brinkHolder: '',
    duel: n === 2 ? participants.map((p) => p.id) : [],
    targetId: '',
  });
  const [elapsed, setElapsed] = useState(0);
  const [live, setLive] = useState('');
  const holdRRef = useRef(0.3);

  const boardRef = useRef<HTMLDivElement>(null);
  const shakeRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const pulseRef = useRef<HTMLDivElement>(null);
  const bombRef = useRef<HTMLDivElement>(null);
  const sparkRef = useRef<HTMLSpanElement>(null);
  const ticketRef = useRef<HTMLDivElement>(null);

  const [reducedMotion] = useState(prefersReducedMotion);
  const boardW = useElementWidth(boardRef, 360);

  /** Frame-loop state that lives across renders */
  const loop = useRef({
    lastUi: 0,
    done: false,
    /** Bomb already went off this round (hidden until the next round) */
    bombGone: false,
    beatAcc: 0,
    boomKey: 0,
    stopDrum: null as (() => void) | null,
  }).current;

  // Two players start straight in the duel intro
  useEffect(() => {
    if (started && n === 2) bombSfx.duelSting();
  }, [started, n]);

  // Leaving the screen cuts the drumroll and every delayed note
  useEffect(
    () => () => {
      loop.stopDrum?.();
      bombSfx.cancel();
    },
    [loop],
  );

  const shake = () => {
    const el = shakeRef.current;
    if (!el || reducedMotion) return;
    el.classList.remove('animate-shake');
    void el.offsetWidth;
    el.classList.add('animate-shake');
  };
  const flash = (big: boolean) => {
    flashRef.current?.animate(
      big
        ? [
            { opacity: 0, background: '#ffffff' },
            { opacity: reducedMotion ? 0.4 : 0.95, background: '#ffffff', offset: 0.15 },
            { opacity: 0, background: '#fed7aa' },
          ]
        : [{ opacity: reducedMotion ? 0.35 : 0.85 }, { opacity: 0 }],
      { duration: big ? 1200 : 450, easing: 'ease-out' },
    );
  };

  const handle = (e: BombEvent) => {
    if (e.type === 'round') {
      loop.bombGone = false;
      loop.beatAcc = 0;
      if (e.kind === 'duel') setLive('마지막 두 명, 폭탄이 두 사람 사이를 오갑니다');
      else if (e.kind === 'escape') setLive(`탈출권 룰렛, 남은 ${e.alive}명`);
      else setLive(`폭탄 돌리기, 남은 ${e.alive}명`);
      setSnap((s) => ({ ...s, holder: e.holder, round: e.round, kind: e.kind, alive: e.alive, last: undefined }));
    } else if (e.type === 'hop') {
      if (game.kind === 'escape') bombSfx.ticketHop(e.burn);
      else bombSfx.bombHop(e.burn);
      setSnap((s) => ({ ...s, holder: e.to }));
    } else if (e.type === 'brink') {
      loop.stopDrum = sound.playDrumroll(BRINK / (fastRef.current ? 2 : 1));
      setLive(`폭탄이 ${nameOf(e.holder)} 손에서 멈췄습니다`);
      setSnap((s) => ({ ...s, brinkHolder: e.holder }));
    } else if (e.type === 'leave') {
      if (e.kind === 'out') {
        // final = the duel blast of a 1등 bet: the deciding moment gets the big slow-motion blast
        loop.bombGone = true;
        if (e.final) bombSfx.bigBlast();
        else bombSfx.blast();
        shake();
        flash(e.final);
        if (e.final) later(shake, 700);
        loop.boomKey++;
        setLive(`${nameOf(e.id)} 펑, ${e.rank}등 탈락`);
      } else {
        bombSfx.ding();
        setLive((prev) =>
          e.final && prev ? `${nameOf(e.id)} 탈출, ${e.rank}등. ${prev}` : `${nameOf(e.id)} 탈출, ${e.rank}등`,
        );
      }
      const nowAlive = game.alive.length;
      if (!e.final && nowAlive === 2) later(() => bombSfx.duelSting(), 950 / (fastRef.current ? 2 : 1));
      setSnap((s) => ({
        ...s,
        holder: e.final ? s.holder : '',
        alive: nowAlive,
        out: { ...s.out, [e.id]: { rank: e.rank, exit: e.kind } },
        last: e.final ? s.last : { id: e.id, rank: e.rank, kind: e.kind },
        duel: !e.final && nowAlive === 2 ? game.alive.map((p) => p.participant.id) : s.duel,
        boom: e.kind === 'out' ? { id: e.id, key: loop.boomKey, big: e.final } : s.boom,
      }));
    } else if (e.type === 'finish') {
      loop.done = true;
      loop.stopDrum?.();
      const name = nameOf(e.target);
      if (e.blast) {
        loop.bombGone = true;
        bombSfx.bigBlast();
        shake();
        flash(true);
        loop.boomKey++;
        later(shake, 700);
        later(() => bombSfx.blast(), 650);
        setLive(`${name} 펑, ${targetLabel} 당첨`);
      } else {
        setLive((prev) => (n > 1 && prev ? `${prev}. ${name} ${target}등 당첨` : `${name} ${target}등 당첨`));
      }
      setSnap((s) => ({
        ...s,
        holder: '',
        brinkHolder: '',
        alive: 0,
        targetId: e.target,
        out: { ...s.out, [e.target]: { rank: e.rank, exit: 'target' } },
        boom: e.blast ? { id: e.target, key: loop.boomKey, big: true } : s.boom,
      }));
      later(() => celebrate({ particles: 110 }), n > 1 ? 1300 : 300);
      later(() => onFinishRef.current(game.results()), RESULT_DELAY);
    }
  };

  const pulse = (burn: number) => {
    const el = pulseRef.current;
    if (!el) return;
    el.animate([{ opacity: 0.25 + burn * 0.5 }, { opacity: 0.1 }], { duration: 420, easing: 'ease-out' });
  };

  useGameLoop((dt, ts) => {
    if (startedRef.current && !loop.done) {
      const step = dt * (fastRef.current ? 2 : 1);
      for (const e of game.update(step)) handle(e);
      // Heartbeat speeds up as the duel fuse burns
      if (!loop.done && game.phase === 'fuse' && game.kind === 'duel') {
        loop.beatAcc += step;
        const every = 0.78 - 0.4 * game.burn;
        if (loop.beatAcc >= every) {
          loop.beatAcc = 0;
          bombSfx.heartbeat(game.burn);
          if (!reducedMotion) pulse(game.burn);
        }
      }
      if (ts - loop.lastUi > 100 || loop.done) {
        loop.lastUi = ts;
        setElapsed(game.elapsed);
      }
    }
    draw(ts, game, startedRef.current, reducedMotion, loop.bombGone);
  }, true);

  /** Point of a token flying from hopFrom to holder, with its arc lift and scale */
  const flightPos = (gm: BombGame) => {
    const hr = holdRRef.current;
    const to = seatPoint(seatOf.get(gm.holder) ?? 0, n, hr);
    const from = gm.hopFrom ? seatPoint(seatOf.get(gm.hopFrom) ?? 0, n, hr) : REST;
    const t = gm.flightT;
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const arc = Math.sin(Math.PI * t);
    return {
      x: from.x + (to.x - from.x) * e,
      y: from.y + (to.y - from.y) * e - arc * (0.04 + dist * 0.22),
      fly: arc * 0.35,
    };
  };

  const draw = (ts: number, gm: BombGame, isLive: boolean, reduceMotion: boolean, gone: boolean) => {
    const bomb = bombRef.current;
    const ticket = ticketRef.current;
    if (!bomb || !ticket) return;
    const hopping = isLive && gm.holder && (gm.phase === 'brink' || (gm.phase === 'fuse' && gm.kind !== 'escape'));
    const bombVisible = !gone && !(isLive && gm.phase === 'done');
    bomb.style.opacity = bombVisible ? '1' : '0';

    // Ticket (escape rounds)
    const ticketOn = isLive && gm.phase === 'fuse' && gm.kind === 'escape' && !!gm.holder;
    ticket.style.opacity = ticketOn ? '1' : '0';
    if (ticketOn) {
      const p = flightPos(gm);
      const bob = reduceMotion ? 0 : Math.sin(ts / 120) * 6;
      ticket.style.left = `${p.x * 100}%`;
      ticket.style.top = `${p.y * 100}%`;
      ticket.style.transform = `translate(-50%, -50%) rotate(${bob}deg) scale(${1 + p.fly})`;
    }

    if (!bombVisible) return;
    let x = REST.x;
    let y = REST.y;
    let fly = 0;
    let burn: number;
    if (hopping) {
      const p = flightPos(gm);
      x = p.x;
      y = p.y;
      fly = p.fly;
      burn = gm.burn;
    } else {
      // Resting on the table: glows hotter as fewer players are left
      burn = isLive && n > 1 ? Math.min(0.6, (1 - gm.alive.length / n) * 0.7) : 0;
    }
    const brink = gm.phase === 'brink';
    const wobble = reduceMotion ? 0 : Math.sin(ts / (90 - burn * 55)) * (4 + burn * 16);
    const jitter = reduceMotion ? 0 : brink ? 7 : burn * burn * 3;
    const jx = jitter ? (Math.random() - 0.5) * jitter : 0;
    const jy = jitter ? (Math.random() - 0.5) * jitter : 0;
    const swell = brink && !reduceMotion ? 0.25 + Math.sin(ts / 60) * 0.08 + gm.brinkT * 0.5 : 0;
    const scale = 1 + burn * 0.4 + fly + swell;
    bomb.style.left = `${x * 100}%`;
    bomb.style.top = `${y * 100}%`;
    bomb.style.transform = `translate(-50%, -50%) translate(${jx}px, ${jy}px) rotate(${wobble}deg) scale(${scale})`;
    const glow = isLive ? 6 + burn * 22 + (brink ? 18 : 0) : 0;
    bomb.style.filter = `drop-shadow(0 0 ${glow}px rgba(244, 63, 94, ${0.25 + burn * 0.6}))`;
    const spark = sparkRef.current;
    if (spark) {
      spark.style.opacity = isLive ? String(0.55 + Math.random() * 0.45) : '0';
      spark.style.transform = `scale(${0.7 + Math.random() * 0.5 + burn * 0.6 + (brink ? 0.8 : 0)}) rotate(${Math.random() * 90}deg)`;
    }
  };

  // ---- derived UI ----
  const phase = game.phase;
  const inDuel = started && snap.duel.length === 2;
  const spotlight = inDuel || (started && !!snap.targetId && n > 1);
  const spotIds = snap.targetId ? [snap.targetId] : snap.duel;

  // Centre caption
  let cap: Caption | null = null;
  if (snap.targetId) {
    const name = nameOf(snap.targetId);
    cap =
      target > 1
        ? { icon: <Bomb className="w-full h-full" />, title: `${name} 펑!`, sub: `${targetLabel} 당첨`, tone: 'target' }
        : {
            icon: <Crown className="w-full h-full" />,
            title: name,
            sub: n > 1 ? '1등 당첨!' : '참가자 한 명 · 1등 당첨',
            tone: 'crown',
          };
  } else if (!started) {
    cap = null;
  } else if (snap.brinkHolder) {
    cap = {
      icon: <Bomb className="w-full h-full" />,
      title: '멈췄다!',
      sub: `${nameOf(snap.brinkHolder)} 손에서…`,
      tone: 'duel',
    };
  } else if (phase === 'pause' && snap.last && !(snap.alive === 2 && game.pauseRemaining <= DUEL_INTRO)) {
    const name = nameOf(snap.last.id);
    cap =
      snap.last.kind === 'out'
        ? {
            icon: <Skull className="w-full h-full" />,
            title: `${name} 펑!`,
            sub: `${snap.last.rank}등 탈락`,
            tone: 'out',
          }
        : {
            icon: <DoorOpen className="w-full h-full" />,
            title: `${name} 탈출!`,
            sub: `탈출 ${snap.last.rank}등`,
            tone: 'safe',
          };
  } else if (phase === 'pause' && snap.alive === 2) {
    cap = {
      icon: <Users className="w-full h-full" />,
      title: '마지막 두 명!',
      sub: snap.duel.map(nameOf).join(' vs '),
      tone: 'duel',
    };
  } else if (phase === 'fuse' && snap.kind === 'duel') {
    cap = {
      icon: <Bomb className="w-full h-full" />,
      title: `누가 ${targetLabel}?`,
      sub: target > 1 ? '터지는 사람이 당첨' : '터지면 2등 · 남으면 1등 당첨',
      tone: 'duel',
    };
  } else if (phase === 'fuse' && snap.kind === 'escape') {
    cap = {
      icon: <DoorOpen className="w-full h-full" />,
      title: '탈출권 룰렛',
      sub: `멈춘 사람이 탈출 ${game.nextRank}등`,
      tone: 'safe',
    };
  } else if (phase === 'fuse') {
    cap = {
      icon: <Bomb className="w-full h-full" />,
      title: '폭탄 돌리기',
      sub: `터지면 ${game.nextRank}등 탈락`,
      tone: 'out',
    };
  }
  const capTone: Record<Caption['tone'], { icon: string; title: string; sub: string }> = {
    idle: { icon: 'text-amber-600', title: 'text-slate-900', sub: 'text-amber-700' },
    safe: { icon: 'text-emerald-600', title: 'text-slate-900', sub: 'text-emerald-700' },
    out: { icon: 'text-rose-500', title: 'text-slate-900', sub: 'text-rose-600' },
    duel: { icon: 'text-rose-400', title: 'text-slate-900', sub: 'text-rose-200' },
    target: { icon: 'text-rose-400', title: 'text-slate-900', sub: 'text-white bg-rose-600 rounded-full px-3' },
    crown: { icon: 'text-amber-400', title: 'text-slate-900', sub: 'text-amber-950 bg-amber-400 rounded-full px-3' },
  };
  const onDark = spotlight;

  // HUD danger pill — the bet rank is always the last one decided
  let danger: React.ReactNode = null;
  if (snap.targetId) {
    danger = <DangerPill locked label="당첨 확정:" name={nameOf(snap.targetId)} />;
  } else if (snap.brinkHolder) {
    danger = <DangerPill locked={false} pulse label="폭탄이 멈춘 곳:" name={nameOf(snap.brinkHolder)} />;
  } else if (started && n > 1) {
    const duelNow = snap.alive === 2;
    danger = (
      <div
        className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${
          duelNow ? 'bg-rose-600 text-white border-rose-700 animate-pulse' : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}
      >
        <Users className="w-3.5 h-3.5 shrink-0" aria-hidden />
        <span>
          {duelNow ? (
            '마지막 두 명'
          ) : (
            <>
              남은 <span className="font-black tabular-nums">{snap.alive}</span>명
            </>
          )}{' '}
          중 한 명이 <span className="font-black">{targetLabel} 당첨</span>
        </span>
      </div>
    );
  }

  // Character size by board width and crowd: sm 40px, md 56px, lg 80px
  const narrow = boardW < 440;
  const charSize: 'sm' | 'md' | 'lg' = narrow ? (n > 8 ? 'sm' : 'md') : boardW >= 540 && n <= 8 ? 'lg' : 'md';
  const charPx = charSize === 'sm' ? 40 : charSize === 'md' ? 56 : 80;
  const seatW = charPx + (narrow ? 20 : 32);
  holdRRef.current = SEAT_R - (charPx * 0.5 + (narrow ? 18 : 26)) / Math.max(1, boardW);
  const runOut = narrow ? 8 : 14;

  // live ranking: players still in first, then those out (best rank first)
  const rows = [...game.players].sort((a, b) => {
    const ra = snap.out[a.participant.id]?.rank ?? 0;
    const rb = snap.out[b.participant.id]?.rank ?? 0;
    if (!ra && !rb) return a.seat - b.seat;
    if (!ra) return -1;
    if (!rb) return 1;
    return ra - rb;
  });

  const boomPt = snap.boom ? seatPoint(seatOf.get(snap.boom.id) ?? 0, n, SEAT_R) : null;
  const holderTone = snap.kind === 'escape' && phase === 'fuse' ? 'ticket' : 'bomb';

  return (
    <GameShell
      game={meta}
      count={count}
      goText="폭탄 점화!"
      elapsed={elapsed}
      remaining={{ left: snap.alive, total: n, label: '남은' }}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      danger={danger}
    >
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
      <div className="flex flex-col md:flex-row gap-3 flex-1 items-center md:items-start md:justify-center">
        <div ref={shakeRef} className="w-full max-w-[min(600px,calc(100vh-10rem))] min-w-0">
          <div
            ref={boardRef}
            className="relative w-full aspect-square rounded-[2.5rem] border-2 border-amber-300/80 bg-amber-100/60 shadow-inner overflow-hidden"
          >
            {/* table */}
            <div
              className="absolute rounded-full bg-gradient-to-br from-amber-50 to-orange-100 border-4 border-amber-200/80 shadow-inner"
              style={{ left: '20%', top: '20%', width: '60%', height: '60%' }}
            />

            {/* spotlight: dims everyone but the last two (then the one who took the bet rank) */}
            <div
              className={`absolute inset-0 z-[15] pointer-events-none bg-slate-950/65 transition-opacity duration-700 ${
                spotlight ? 'opacity-100' : 'opacity-0'
              }`}
            />
            {/* heartbeat vignette */}
            <div
              ref={pulseRef}
              className={`absolute inset-0 z-[16] pointer-events-none rounded-[2.5rem] ${inDuel && !snap.targetId ? 'opacity-10' : 'opacity-0'}`}
              style={{ boxShadow: 'inset 0 0 90px 30px rgba(225, 29, 72, 0.9)' }}
            />

            {/* centre caption */}
            <div
              className="absolute inset-0 z-[26] flex items-center justify-center pointer-events-none"
              style={{ paddingTop: '16%' }}
            >
              {cap && (
                <div key={`${cap.title}|${cap.sub}`} className="text-center px-2 max-w-[46%] animate-pop-in">
                  <div
                    className={`mx-auto w-7 h-7 sm:w-10 sm:h-10 ${capTone[cap.tone].icon} ${
                      cap.tone === 'duel' && !snap.brinkHolder ? 'animate-pulse' : ''
                    }`}
                    aria-hidden
                  >
                    {cap.icon}
                  </div>
                  <div
                    className={`mt-1 text-base sm:text-2xl lg:text-3xl font-black leading-tight break-keep ${
                      onDark ? 'text-white drop-shadow' : capTone[cap.tone].title
                    }`}
                  >
                    {cap.title}
                  </div>
                  <div
                    className={`mt-1 inline-block text-xs sm:text-base font-extrabold leading-6 break-keep ${
                      onDark && (cap.tone === 'safe' || cap.tone === 'out' || cap.tone === 'idle')
                        ? 'text-white/85'
                        : capTone[cap.tone].sub
                    }`}
                  >
                    {cap.sub}
                  </div>
                </div>
              )}
            </div>

            {/* seats */}
            {game.players.map((p) => {
              const id = p.participant.id;
              const pt = seatPoint(p.seat, n, SEAT_R);
              const out = snap.out[id];
              const isHolder = snap.holder === id && !snap.targetId;
              const isTarget = snap.targetId === id;
              const lit = spotlight && spotIds.includes(id);
              const above = pt.y < 0.45;
              const len = Math.hypot(pt.x - 0.5, pt.y - 0.5) || 1;
              const dx = ((pt.x - 0.5) / len) * runOut;
              const dy = ((pt.y - 0.5) / len) * runOut;
              const ringCls = isTarget
                ? target > 1
                  ? 'ring-4 ring-rose-500 bg-rose-100 scale-110'
                  : 'ring-4 ring-amber-400 bg-amber-100 scale-110'
                : isHolder
                  ? holderTone === 'ticket'
                    ? 'ring-4 ring-emerald-400/90 bg-emerald-100/80 scale-110'
                    : 'ring-4 ring-rose-400/80 bg-rose-100/80 scale-110'
                  : '';
              return (
                <div
                  key={id}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center ${above ? 'flex-col-reverse' : 'flex-col'} ${
                    lit ? 'z-[25]' : ''
                  }`}
                  style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%`, width: seatW }}
                >
                  <div className="relative">
                    {lit && (
                      <div
                        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none"
                        style={{
                          width: charPx * 2.1,
                          height: charPx * 2.1,
                          background:
                            'radial-gradient(circle, rgba(254,243,199,0.85) 0%, rgba(254,243,199,0.35) 45%, rgba(254,243,199,0) 70%)',
                        }}
                        aria-hidden
                      />
                    )}
                    <div
                      className={`relative rounded-full transition-all duration-150 ${out?.exit === 'out' ? 'grayscale opacity-45' : ''} ${
                        isTarget && target > 1 ? 'brightness-75 saturate-50' : ''
                      } ${ringCls}`}
                    >
                      {out?.exit === 'safe' ? (
                        <Escapee participant={p.participant} size={charSize} dx={dx} dy={dy} />
                      ) : (
                        <MemberCharacter
                          participant={p.participant}
                          size={charSize}
                          isRunning={isHolder && !reducedMotion}
                          isWinner={isTarget && target === 1}
                          mood={
                            out?.exit === 'out'
                              ? 'dizzy'
                              : isTarget
                                ? 'sweat'
                                : isHolder && holderTone !== 'ticket'
                                  ? 'shock'
                                  : 'normal'
                          }
                          showDust={false}
                        />
                      )}
                    </div>
                    {out && (
                      <span
                        key={`stamp-${out.exit}`}
                        className={`absolute ${above ? '-bottom-1.5 -rotate-6' : '-top-1.5 rotate-12'} -right-2 flex items-center gap-0.5 px-1 py-0.5 rounded-md border-2 font-black whitespace-nowrap animate-pop-in shadow-sm ${
                          out.exit === 'target'
                            ? target > 1
                              ? 'border-rose-700 bg-rose-600 text-white text-xs sm:text-sm'
                              : 'border-amber-500 bg-amber-300 text-amber-950 text-xs sm:text-sm'
                            : out.exit === 'safe'
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-700 text-[10px] sm:text-xs'
                              : 'border-rose-500 bg-white/90 text-rose-600 text-[10px] sm:text-xs'
                        }`}
                      >
                        {out.exit === 'safe' && <DoorOpen className="w-3 h-3" aria-hidden />}
                        {out.exit === 'out' && narrow && <Skull className="w-3 h-3" aria-hidden />}
                        {out.exit === 'target' && target === 1 && <Crown className="w-3 h-3" aria-hidden />}
                        {out.exit === 'target'
                          ? `${targetLabel} 당첨`
                          : narrow
                            ? `${out.rank}등`
                            : out.exit === 'safe'
                              ? `탈출 ${out.rank}등`
                              : `${out.rank}등 탈락`}
                      </span>
                    )}
                  </div>
                  <span
                    className={`my-0.5 max-w-full truncate px-1.5 rounded-md text-[10px] sm:text-xs font-bold leading-4 ${
                      isTarget
                        ? target > 1
                          ? 'bg-rose-600 text-white'
                          : 'bg-amber-400 text-amber-950'
                        : lit
                          ? 'bg-white text-slate-900'
                          : out?.exit === 'out'
                            ? 'bg-slate-200 text-slate-400 line-through'
                            : out?.exit === 'safe'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-white/90 text-slate-800'
                    }`}
                  >
                    {p.participant.name}
                  </span>
                </div>
              );
            })}

            {/* blast */}
            {snap.boom && boomPt && (
              <Boom key={`boom-${snap.boom.key}`} x={boomPt.x} y={boomPt.y} big={snap.boom.big} />
            )}

            {/* escape ticket */}
            <div
              ref={ticketRef}
              className="absolute z-30 pointer-events-none flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500 text-white text-[11px] sm:text-sm font-black shadow-lg ring-2 ring-white"
              style={{ left: '50%', top: '50%', transform: 'translate(-50%, -50%)', opacity: 0 }}
              aria-hidden
            >
              <DoorOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              탈출
            </div>

            {/* bomb */}
            <div
              ref={bombRef}
              className="absolute z-30 pointer-events-none text-4xl sm:text-5xl leading-none"
              style={{ left: `${REST.x * 100}%`, top: `${REST.y * 100}%`, transform: 'translate(-50%, -50%)' }}
              aria-hidden
            >
              <span className="relative inline-block">
                💣
                <span ref={sparkRef} className="absolute -top-2 -right-2 text-lg sm:text-xl opacity-0">
                  ✨
                </span>
              </span>
            </div>

            <div ref={flashRef} className="absolute inset-0 bg-orange-100 opacity-0 pointer-events-none z-50" />
          </div>
        </div>

        <ol
          className="w-full md:w-60 shrink-0 bg-white/95 rounded-2xl border border-amber-200 p-2 grid grid-cols-2 md:grid-cols-1 gap-1 content-start"
          aria-label="실시간 순위"
        >
          {rows.map((p) => {
            const id = p.participant.id;
            const out = snap.out[id];
            const isTarget = snap.targetId === id;
            const isHolder = snap.holder === id && !snap.targetId;
            const inDuelRow = inDuel && !out && snap.duel.includes(id);
            const bg = isTarget
              ? target > 1
                ? 'bg-rose-100 ring-1 ring-rose-400'
                : 'bg-amber-100 ring-1 ring-amber-400'
              : out?.exit === 'out'
                ? 'bg-slate-100'
                : out?.exit === 'safe'
                  ? 'bg-emerald-50'
                  : inDuelRow
                    ? 'bg-rose-50 ring-1 ring-rose-300'
                    : 'bg-amber-50';
            let status: React.ReactNode;
            if (isTarget) {
              status = (
                <span className={`flex items-center gap-0.5 ${target > 1 ? 'text-rose-600' : 'text-amber-600'}`}>
                  {target > 1 ? (
                    <Bomb className="w-3.5 h-3.5" aria-hidden />
                  ) : (
                    <Crown className="w-3.5 h-3.5" aria-hidden />
                  )}
                  당첨
                </span>
              );
            } else if (out?.exit === 'safe') {
              status = (
                <span className="flex items-center gap-0.5 text-emerald-700">
                  <DoorOpen className="w-3.5 h-3.5" aria-hidden />
                  탈출
                </span>
              );
            } else if (out?.exit === 'out') {
              status = (
                <span className="flex items-center gap-0.5 text-slate-400">
                  <Skull className="w-3.5 h-3.5" aria-hidden />
                  탈락
                </span>
              );
            } else if (isHolder) {
              status =
                holderTone === 'ticket' ? (
                  <span className="flex items-center gap-0.5 text-emerald-600">
                    <DoorOpen className="w-3.5 h-3.5" aria-hidden />
                    탈출권
                  </span>
                ) : (
                  <span className="flex items-center gap-0.5 text-rose-600">
                    <Bomb className="w-3.5 h-3.5" aria-hidden />
                    폭탄
                  </span>
                );
            } else {
              status = <span className="text-amber-700">{inDuelRow ? '결승' : '남음'}</span>;
            }
            return (
              <li key={id} className={`flex items-center gap-2 px-2 py-1.5 rounded-xl text-xs transition-colors ${bg}`}>
                <span
                  className={`w-7 text-center font-black tabular-nums ${
                    !out ? 'text-slate-300' : out.exit === 'safe' ? 'text-emerald-600' : 'text-rose-500'
                  }`}
                >
                  {out ? `${out.rank}등` : '–'}
                </span>
                <span aria-hidden className={out?.exit === 'out' ? 'grayscale opacity-50' : ''}>
                  {emojiOf(p.participant)}
                </span>
                <span
                  className={`font-bold truncate flex-1 ${out?.exit === 'out' ? 'text-slate-400' : 'text-slate-800'}`}
                >
                  {p.participant.name}
                </span>
                <span className="shrink-0 text-[11px] font-bold">{status}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </GameShell>
  );
};
