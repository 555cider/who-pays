import React, { useLayoutEffect, useRef, useState } from 'react';
import { CircleCheck, Drum, HandCoins, Target } from 'lucide-react';
import { GameViewProps } from '../../types';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { resolveTargetRank } from '../../utils/rank';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { WheelEvent, WheelGame, WheelKind, WheelPhase } from './engine';
import { meta } from './meta';
import { emojiOf } from '../../data/roster';

/** SVG units: viewBox is -VB..VB on both axes */
const VB = 110;
/** Wheel radius */
const R = 92;
/** Hub radius (centre disc that does not turn) */
const HUB_R = 25;
const TAU = Math.PI * 2;
/** Pointer pivot (top of the drop) */
const PIVOT_Y = -R - 14;
const BULBS = 24;

/** Pastels ordered so neighbours contrast */
const PALETTE = [
  '#fde68a', // amber-200
  '#bae6fd', // sky-200
  '#fecdd3', // rose-200
  '#d9f99d', // lime-200
  '#ddd6fe', // violet-200
  '#fed7aa', // orange-200
  '#99f6e4', // teal-200
  '#fbcfe8', // pink-200
  '#fef08a', // yellow-200
  '#c7d2fe', // indigo-200
  '#a7f3d0', // emerald-200
  '#f5d0fe', // fuchsia-200
];

const KIND_LABEL: Record<WheelKind, string> = { safe: '통과', out: '탈락' };

/** Wheel-local angle (clockwise from 12 o'clock) → SVG point */
function pt(a: number, r: number) {
  return `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`;
}

function slicePath(start: number, width: number) {
  if (width <= 1e-4) return '';
  if (width >= TAU - 1e-4) {
    return `M ${pt(0, R)} A ${R} ${R} 0 1 1 ${pt(Math.PI, R)} A ${R} ${R} 0 1 1 ${pt(0, R)} Z`;
  }
  const large = width > Math.PI ? 1 : 0;
  return `M 0 0 L ${pt(start, R)} A ${R} ${R} 0 ${large} 1 ${pt(start + width, R)} Z`;
}

/** Rough text width in em: Hangul/CJK ≈ 1em, others ≈ 0.6em */
function emWidth(s: string) {
  let w = 0;
  for (const ch of s) w += /[ᄀ-ᇿ　-鿿가-힯]/.test(ch) ? 1 : 0.62;
  return w;
}

/**
 * Slice label layout. The emoji sits upright near the rim; the name runs along the slice's
 * bisector (reading outward) and ends just inside the emoji. Shrink to fit, then truncate.
 */
function fitName(name: string, sliceW: number) {
  const half = Math.min(sliceW, Math.PI) / 2;
  const emojiR = R * 0.84;
  const emojiFs = Math.min(22, Math.max(10, 2 * emojiR * Math.sin(half) * 0.4));
  const nameEnd = emojiR - emojiFs * 0.6 - 2;
  const length = nameEnd - (HUB_R + 3);
  // Slice thickness around the middle of the name run
  const thick = 2 * ((nameEnd + HUB_R) / 2) * Math.sin(half) * 0.78;
  const maxFs = Math.min(14, thick);
  const minFs = 7.5;
  let fs = Math.max(minFs, Math.min(maxFs, length / Math.max(1, emWidth(name))));
  let text = name;
  if (emWidth(text) * fs > length + 0.01) {
    fs = minFs;
    const chars = [...name];
    while (chars.length > 1 && (emWidth(chars.join('')) + 0.62) * fs > length) chars.pop();
    text = chars.join('') + '…';
  }
  return { text, fs, nameEnd, emojiFs, emojiR };
}

interface Stop {
  id: string;
  rank: number;
  kind: WheelKind;
  outNo: number;
}

interface Snapshot {
  round: number;
  alive: number;
  phase: WheelPhase;
  /** Two names left: from the pause before the final spin to the end */
  climax: boolean;
  /** Final spin is under way (not the pause) */
  finalSpin: boolean;
  pointed: string;
  /** Spinning slower than this share of the start speed: names are readable */
  slow: boolean;
  /** What the current spin hands out */
  stake?: { rank: number; kind: WheelKind };
  out: Record<string, Stop>;
  lastStop?: Stop;
  /** Name left after the final spin (takes the bet rank) */
  left: string;
}

export const WheelView: React.FC<GameViewProps> = ({ participants, targetRank, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);
  const { nameOf } = usePlayers(participants);

  const n = participants.length;
  const target = resolveTargetRank(targetRank, n);

  const gameRef = useRef<WheelGame | null>(null);
  if (!gameRef.current) gameRef.current = new WheelGame(participants, target);
  const game = gameRef.current;

  const [snap, setSnap] = useState<Snapshot>(() => ({
    round: 0,
    alive: n,
    phase: game.phase,
    climax: false,
    finalSpin: false,
    pointed: '',
    slow: false,
    out: {},
    left: '',
  }));
  const [elapsed, setElapsed] = useState(0);
  const [lockedId, setLockedId] = useState('');

  const wheelRef = useRef<SVGGElement>(null);
  const pointerRef = useRef<SVGGElement>(null);
  const sliceRefs = useRef(new Map<string, SVGGElement>());
  const pathRefs = useRef(new Map<string, SVGPathElement>());
  const labelRefs = useRef(new Map<string, SVGGElement>());
  const pegRefs = useRef(new Map<string, SVGCircleElement>());
  const bulbRefs = useRef<(SVGCircleElement | null)[]>([]);
  /** Per-frame step and draw, built once by the layout effect below (they share its closure state) */
  const frameRef = useRef<(dt: number, ts: number) => void>(() => {});

  // layout effect: the wheel gets its first pose before the first paint
  useLayoutEffect(() => {
    const g = gameRef.current!;
    const reduce = prefersReducedMotion();
    let lastUi = 0;
    let lastTick = 0;
    let flick = 0;
    let bulbT = 0;
    let done = false; // n<=1 starts finished; update() still has to emit the finish event
    let locked = '';
    let stopRoll: (() => void) | null = null;

    const lock = (id: string) => {
      if (locked) return;
      locked = id;
      setLockedId(id);
      later(() => sound.playBusted(), 350);
    };
    const speedUp = () => (fastRef.current ? 2 : 1);

    const handle = (e: WheelEvent, ts: number) => {
      if (e.type === 'climax') {
        // Heartbeat while the last two names wait for the final spin
        sound.playDangerSwap();
        const beat = 520 / speedUp();
        later(() => sound.playThud(0.5), beat);
        later(() => sound.playThud(0.7), beat * 1.45);
        setSnap((s) => ({
          ...s,
          climax: true,
          finalSpin: false,
          phase: 'lead',
          lastStop: undefined,
          stake: undefined,
        }));
      } else if (e.type === 'round') {
        sound.playWhoosh();
        if (e.deciding) {
          stopRoll?.();
          stopRoll = sound.playDrumroll(e.duration / speedUp());
        }
        setSnap((s) => ({
          ...s,
          round: e.round,
          alive: e.alive,
          phase: 'spin',
          finalSpin: e.deciding,
          slow: false,
          stake: { rank: e.rank, kind: e.kind },
          lastStop: undefined,
        }));
      } else if (e.type === 'tick') {
        flick = Math.min(1.4, flick + 0.6 + (1 - e.speed) * 0.8);
        if (ts - lastTick > 32) {
          lastTick = ts;
          const slow = 1 - e.speed;
          sound.playBeep(760 + slow * 760, 0.035, 'square', 0.025 + slow * 0.035);
        }
      } else if (e.type === 'stop') {
        stopRoll?.();
        stopRoll = null;
        if (e.deciding) sound.playReveal();
        else if (e.kind === 'safe') sound.playFinishLine(true);
        else sound.playFinishLine(false);
        const stop: Stop = { id: e.victim, rank: e.rank, kind: e.kind, outNo: e.outNo };
        setSnap((s) => ({
          ...s,
          phase: 'reveal',
          pointed: e.victim,
          alive: g.alive.length,
          out: { ...s.out, [e.victim]: stop },
          lastStop: stop,
        }));
      } else if (e.type === 'remove') {
        // The final removal hands the whole wheel to the one left: the bet rank is decided now
        if (e.left) lock(e.left);
        setSnap((s) => ({ ...s, phase: 'remove', left: e.left ?? s.left }));
      } else if (e.type === 'finish') {
        done = true;
        if (e.left) lock(e.left);
        setSnap((s) => ({ ...s, phase: 'done', alive: g.alive.length, left: e.left }));
        later(() => celebrate({ particles: 90, originY: 0.6, spread: 80 }), 300);
        later(() => onFinishRef.current(g.results()), n > 1 ? 2000 : 1600);
      }
    };

    const draw = (dt: number) => {
      const wheel = wheelRef.current;
      if (wheel) wheel.setAttribute('transform', `rotate(${((g.angle * 180) / Math.PI).toFixed(3)})`);
      const slices = g.slices();
      const onWheel = new Set(slices.map((s) => s.id));
      const popping = g.phase === 'done' ? g.left : g.phase === 'reveal' || g.phase === 'remove' ? g.victim : '';
      for (const s of slices) {
        const mid = s.start + s.width / 2;
        const grp = sliceRefs.current.get(s.id);
        if (grp) {
          // Picked slice slides out a little toward the pointer
          const out = s.id === popping && !reduce && slices.length > 1 ? 4 * Math.min(1, g.phaseProgress * 4) : 0;
          grp.setAttribute(
            'transform',
            `translate(${(Math.sin(mid) * out).toFixed(2)} ${(-Math.cos(mid) * out).toFixed(2)})`,
          );
          grp.style.display = '';
        }
        pathRefs.current.get(s.id)?.setAttribute('d', slicePath(s.start, s.width));
        const label = labelRefs.current.get(s.id);
        if (label) {
          label.setAttribute('transform', `rotate(${((mid * 180) / Math.PI).toFixed(3)})`);
          const full = TAU / Math.max(1, slices.length - (popping && g.phase === 'remove' ? 1 : 0));
          label.style.opacity = String(Math.min(1, s.width / (full * 0.6)));
          // Keep labels readable on screen: the emoji stays upright and names on the left half
          // read inward instead of upside down.
          const screen = (((mid + g.angle) % TAU) + TAU) % TAU;
          const [emoji, nameEl] = Array.from(label.children) as SVGTextElement[];
          if (emoji) {
            const er = emoji.dataset.r ?? '0';
            emoji.setAttribute('transform', `rotate(${((-screen * 180) / Math.PI).toFixed(2)} 0 ${-Number(er)})`);
          }
          if (nameEl) {
            const end = Number(nameEl.dataset.end ?? '0');
            const flip = screen > Math.PI;
            nameEl.setAttribute('transform', flip ? 'rotate(90)' : 'rotate(-90)');
            nameEl.setAttribute('x', String(flip ? -end : end));
            nameEl.setAttribute('text-anchor', flip ? 'start' : 'end');
          }
        }
        const peg = pegRefs.current.get(s.id);
        if (peg) {
          peg.setAttribute('cx', (Math.sin(s.start) * (R - 3.5)).toFixed(2));
          peg.setAttribute('cy', (-Math.cos(s.start) * (R - 3.5)).toFixed(2));
          peg.style.display = slices.length > 1 ? '' : 'none';
        }
      }
      for (const [id, grp] of sliceRefs.current) if (!onWheel.has(id)) grp.style.display = 'none';
      for (const [id, peg] of pegRefs.current) if (!onWheel.has(id)) peg.style.display = 'none';

      flick *= Math.exp(-dt * 14);
      const pointer = pointerRef.current;
      if (pointer) pointer.setAttribute('transform', `rotate(${reduce ? 0 : (-flick * 18).toFixed(2)} 0 ${PIVOT_Y})`);

      // Rim bulbs: chase while spinning (faster in the final spin), all lit at the end
      const climaxNow = g.deciding && g.phase !== 'done';
      if (!reduce && (g.phase === 'spin' || (climaxNow && g.phase === 'lead')))
        bulbT += dt * (climaxNow ? 14 : 7) * speedUp();
      const step = Math.floor(bulbT);
      bulbRefs.current.forEach((b, i) => {
        if (!b) return;
        const lit = g.phase === 'done' || (climaxNow ? (i + step) % 3 === 0 : (i + step) % 2 === 0);
        b.setAttribute('fill', lit ? '#fffbeb' : climaxNow ? '#b45309' : '#fcd34d');
      });
    };

    frameRef.current = (dt: number, ts: number) => {
      if (startedRef.current && !done) {
        for (const e of g.update(dt * speedUp())) handle(e, ts);
        if (ts - lastUi > 100 || done) {
          lastUi = ts;
          setElapsed(g.elapsed);
          if (g.phase === 'spin') {
            const pointed = g.pointed();
            const slow = g.speed < 0.3;
            setSnap((s) => (s.pointed === pointed && s.slow === slow ? s : { ...s, pointed, slow }));
          }
        }
      }
      draw(dt);
    };

    draw(0);
    return () => stopRoll?.();
    // game/targetRank are fixed for the lifetime of this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // the loop also draws before GO and after the finish (pointer flick, bulbs)
  useGameLoop((dt, ts) => frameRef.current(dt, ts), true);

  // ---- derived UI ----
  const spinning = started && snap.phase === 'spin';
  const finished = snap.phase === 'done';
  /** Spotlight: the stage darkens from the pause before the final spin until the result */
  const spotlight = snap.climax && n > 1;
  const finalists = spotlight ? game.players.filter((p) => p.alive || p.participant.id === snap.lastStop?.id) : [];
  const otherFinalist = finalists.find((p) => p.participant.id !== snap.pointed && p.alive);
  /** Spins left until the bet rank is decided (the final spin decides it) */
  const spinsLeft = Math.max(0, snap.alive - 1);

  const rule =
    n <= 1
      ? '혼자 참가하면 바로 결정'
      : target === n
        ? '바늘이 멈추면 통과, 끝까지 남으면 당첨'
        : target === 1
          ? '바늘이 멈추면 탈락, 끝까지 남으면 1등 당첨'
          : `${n - target}명 탈락 뒤 ${target - 1}명 통과, 남으면 ${target}등 당첨`;

  let danger: React.ReactNode = null;
  if (lockedId) {
    danger = <DangerPill locked label="당첨 확정:" name={nameOf(lockedId)} />;
  } else if (spotlight && snap.finalSpin && spinning) {
    danger = (
      <DangerPill
        locked={false}
        pulse
        label={`남는 사람이 ${target}등 당첨 · 지금`}
        name={otherFinalist?.participant.name ?? '…'}
      />
    );
  } else if (spotlight) {
    danger = <DangerPill locked={false} pulse label={`${target}등 당첨 결정 ·`} name="마지막 한 바퀴" />;
  } else if (started && n > 1 && spinsLeft > 0) {
    danger = (
      <div className="px-3 py-1 rounded-full text-xs font-bold border bg-rose-50 text-rose-800 border-rose-200 whitespace-nowrap">
        {target}등 당첨 결정까지 <span className="font-black tabular-nums">{spinsLeft}</span>판
      </div>
    );
  }

  // Caption: the one line the room reads aloud
  let caption: { text: string; tone: 'rule' | 'safe' | 'out' | 'climax' | 'paid'; key: string };
  if (lockedId) {
    caption = { text: `${nameOf(lockedId)} ${target}등 당첨!`, tone: 'paid', key: 'paid' };
  } else if (snap.lastStop && (snap.phase === 'reveal' || snap.phase === 'remove')) {
    const s = snap.lastStop;
    caption = {
      text: `${nameOf(s.id)} ${s.rank}등 ${KIND_LABEL[s.kind]}${s.kind === 'safe' ? '!' : ''}`,
      tone: s.kind,
      key: `stop${s.outNo}`,
    };
  } else if (spotlight && snap.finalSpin && snap.stake) {
    caption = {
      text: snap.slow
        ? '멈춘다… 멈춘다…'
        : `멈추면 ${snap.stake.rank}등 ${KIND_LABEL[snap.stake.kind]}, 남으면 ${target}등 당첨`,
      tone: 'climax',
      key: snap.slow ? 'creep' : 'final',
    };
  } else if (spotlight) {
    caption = { text: '운명의 마지막 한 바퀴', tone: 'climax', key: 'climax' };
  } else {
    caption = { text: rule, tone: 'rule', key: 'rule' };
  }
  const captionCls: Record<typeof caption.tone, string> = {
    rule: 'bg-white text-slate-700 border-amber-200',
    safe: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    out: 'bg-slate-100 text-slate-700 border-slate-300',
    climax: 'bg-slate-900 text-amber-300 border-slate-900',
    paid: 'bg-rose-600 text-white border-rose-700',
  };

  const revealing = snap.phase === 'reveal' || snap.phase === 'remove' || (finished && n > 1);
  const hotId = lockedId || (spotlight && snap.finalSpin && snap.slow ? snap.pointed : '');
  // Labels are sized for the slices on the wheel: the picked slice stays until its removal starts
  const onWheel = snap.phase === 'reveal' ? snap.alive + 1 : Math.max(1, snap.alive);
  const sliceW = TAU / Math.max(1, onWheel);
  // Slice in the spotlight: the one just picked, or the one left once the bet rank is decided
  const victimId = lockedId || (revealing ? (snap.lastStop?.id ?? '') : '');

  // live ranking: still on the wheel first (seat order), then those decided (best rank first)
  const rankOf = (id: string) => snap.out[id]?.rank ?? (lockedId === id ? target : 0);
  const rows = [...game.players].sort((a, b) => {
    const ra = rankOf(a.participant.id);
    const rb = rankOf(b.participant.id);
    if (!ra && !rb) return a.seat - b.seat;
    if (!ra) return -1;
    if (!rb) return 1;
    return ra - rb;
  });

  return (
    <GameShell
      game={meta}
      count={count}
      goText="돌림판 돌리기!"
      elapsed={elapsed}
      remaining={{ left: snap.alive, total: n, label: '돌림판 위' }}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={snap.round > 0 && <span className="text-xs font-semibold text-slate-500">{snap.round}판째</span>}
      danger={danger}
    >
      <div className="flex flex-col md:flex-row gap-3 flex-1 items-center md:items-start md:justify-center">
        <div className="w-full max-w-[min(600px,calc(100vh-11rem))] min-w-0">
          <div
            className={`relative w-full aspect-square rounded-[2.5rem] border-2 shadow-inner overflow-hidden motion-safe:transition-colors motion-safe:duration-700 ${
              spotlight ? 'bg-slate-900 border-slate-700' : 'bg-amber-100/60 border-amber-300/80'
            }`}
          >
            {spotlight && (
              <div
                aria-hidden
                className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_50%,rgba(253,230,138,0.35)_0%,rgba(253,230,138,0.12)_45%,transparent_70%)]"
              />
            )}
            <svg
              overflow="visible"
              viewBox={`${-VB} ${-VB} ${VB * 2} ${VB * 2}`}
              className="absolute inset-0 w-full h-full"
              role="img"
              aria-label={`돌림판: ${game.alive.map((p) => p.participant.name).join(', ')}`}
            >
              {/* rim with bulbs */}
              <circle r={R + 7} fill="#f59e0b" stroke="#b45309" strokeWidth={1.5} />
              {Array.from({ length: BULBS }, (_, i) => {
                const a = (i / BULBS) * TAU;
                return (
                  <circle
                    key={i}
                    ref={(el) => {
                      bulbRefs.current[i] = el;
                    }}
                    cx={Math.sin(a) * (R + 3.6)}
                    cy={-Math.cos(a) * (R + 3.6)}
                    r={1.6}
                    fill={i % 2 === 0 ? '#fffbeb' : '#fcd34d'}
                  />
                );
              })}

              {/* turning wheel */}
              <g ref={wheelRef}>
                {game.players.map((p) => {
                  const id = p.participant.id;
                  const fill = PALETTE[p.seat % PALETTE.length];
                  const isVictim = victimId === id;
                  const isPaid = lockedId === id;
                  const isHot = hotId === id || isVictim;
                  const dim = revealing && !isVictim;
                  const lab = fitName(p.participant.name, sliceW);
                  const passed = isVictim && !isPaid && snap.out[id]?.kind === 'safe';
                  return (
                    <g
                      key={id}
                      ref={(el) => {
                        if (el) sliceRefs.current.set(id, el);
                        else sliceRefs.current.delete(id);
                      }}
                    >
                      <path
                        ref={(el) => {
                          if (el) pathRefs.current.set(id, el);
                          else pathRefs.current.delete(id);
                        }}
                        fill={isPaid ? '#fb7185' : passed ? '#6ee7b7' : isVictim ? '#cbd5e1' : fill}
                        stroke={
                          isPaid || (isHot && !isVictim)
                            ? '#e11d48'
                            : passed
                              ? '#059669'
                              : isVictim
                                ? '#475569'
                                : '#ffffff'
                        }
                        strokeWidth={isHot ? 2.4 : 1.2}
                        strokeLinejoin="round"
                        opacity={dim ? 0.5 : 1}
                        style={{ transition: 'opacity 200ms, fill 200ms' }}
                      />
                      <g
                        ref={(el) => {
                          if (el) labelRefs.current.set(id, el);
                          else labelRefs.current.delete(id);
                        }}
                        opacity={dim ? 0.5 : 1}
                      >
                        {/* transform/x/anchor are set every frame in draw() (screen-upright labels) */}
                        <text
                          y={-lab.emojiR}
                          data-r={lab.emojiR}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={lab.emojiFs}
                        >
                          {emojiOf(p.participant)}
                        </text>
                        <text
                          data-end={lab.nameEnd}
                          dominantBaseline="central"
                          fontSize={lab.fs}
                          fontWeight={900}
                          fill={isPaid ? '#ffffff' : '#0f172a'}
                          stroke={isPaid ? '#be123c' : 'rgba(255,255,255,0.85)'}
                          strokeWidth={lab.fs * 0.22}
                          strokeLinejoin="round"
                          paintOrder="stroke"
                        >
                          {lab.text}
                        </text>
                      </g>
                    </g>
                  );
                })}
                {game.players.map((p) => (
                  <circle
                    key={`peg-${p.participant.id}`}
                    ref={(el) => {
                      if (el) pegRefs.current.set(p.participant.id, el);
                      else pegRefs.current.delete(p.participant.id);
                    }}
                    r={1.9}
                    fill="#ffffff"
                    stroke="#b45309"
                    strokeWidth={0.8}
                  />
                ))}
              </g>

              {/* hub */}
              <circle r={HUB_R} fill="#ffffff" stroke={spotlight ? '#e11d48' : '#f59e0b'} strokeWidth={2.5} />

              {/* pointer: hangs from a pivot above the rim, flicks on each peg */}
              <g ref={pointerRef}>
                <path
                  d={`M -8 ${PIVOT_Y} A 8 8 0 0 1 8 ${PIVOT_Y} L 0 ${-R + 9} Z`}
                  fill="#e11d48"
                  stroke="#881337"
                  strokeWidth={1.4}
                  strokeLinejoin="round"
                  style={{ filter: 'drop-shadow(0 1.5px 1.5px rgba(0,0,0,0.3))' }}
                />
                <circle cy={PIVOT_Y} r={2.6} fill="#fff1f2" />
              </g>
            </svg>

            {/* hub text */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="text-center w-[21%] leading-tight">
                {lockedId ? (
                  <div key="paid" className="animate-pop-in">
                    <HandCoins className="w-5 h-5 sm:w-7 sm:h-7 mx-auto text-rose-600" aria-hidden />
                    <div className="text-xs sm:text-lg font-black text-slate-900 truncate">{nameOf(lockedId)}</div>
                    <div className="text-[10px] sm:text-sm font-black text-rose-600">{target}등 당첨</div>
                  </div>
                ) : snap.lastStop && revealing ? (
                  <div key={`s${snap.lastStop.outNo}`} className="animate-pop-in">
                    <div className="text-[10px] sm:text-sm font-bold text-slate-600 truncate">
                      {nameOf(snap.lastStop.id)}
                    </div>
                    <div className="text-lg sm:text-3xl font-black text-slate-900 tabular-nums">
                      {snap.lastStop.rank}등
                    </div>
                    <div
                      className={`text-[10px] sm:text-sm font-black ${
                        snap.lastStop.kind === 'safe' ? 'text-emerald-600' : 'text-slate-500'
                      }`}
                    >
                      {KIND_LABEL[snap.lastStop.kind]}
                    </div>
                  </div>
                ) : spotlight && !snap.finalSpin ? (
                  <div key="climax" className="animate-pop-in">
                    <Drum className="w-5 h-5 sm:w-7 sm:h-7 mx-auto text-rose-600" aria-hidden />
                    <div className="text-xs sm:text-lg font-black text-slate-900">마지막</div>
                    <div className="text-[10px] sm:text-sm font-bold text-rose-600">2명</div>
                  </div>
                ) : spinning && snap.stake ? (
                  <div key={`r${snap.round}`}>
                    <div className="text-[10px] sm:text-xs font-bold text-slate-500">
                      {snap.finalSpin ? '남는 사람' : '바늘이 멈추면'}
                    </div>
                    <div
                      className={`text-lg sm:text-3xl font-black tabular-nums ${snap.finalSpin ? 'text-rose-600' : 'text-slate-900'}`}
                    >
                      {snap.finalSpin ? target : snap.stake.rank}등
                    </div>
                    <div
                      className={`text-[10px] sm:text-sm font-black ${
                        snap.finalSpin
                          ? 'text-rose-600'
                          : snap.stake.kind === 'safe'
                            ? 'text-emerald-600'
                            : 'text-slate-500'
                      }`}
                    >
                      {snap.finalSpin ? '당첨' : KIND_LABEL[snap.stake.kind]}
                    </div>
                  </div>
                ) : (
                  <div className="text-2xl sm:text-4xl" aria-hidden>
                    🎡
                  </div>
                )}
              </div>
            </div>

            {/* the pause before the final spin: a title card over the wheel */}
            {spotlight && snap.phase === 'lead' && (
              <div className="absolute inset-x-0 top-[20%] flex justify-center pointer-events-none">
                <div className="animate-pop-in px-4 py-2 sm:px-6 sm:py-3 rounded-2xl bg-slate-900/90 border border-amber-400/60 text-center shadow-lg">
                  <div className="text-lg sm:text-3xl font-black text-amber-300">운명의 마지막 한 바퀴</div>
                  <div className="text-xs sm:text-base font-bold text-white mt-0.5">
                    {finalists.map((p) => p.participant.name).join(' vs ')}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="w-full md:w-64 shrink-0 flex flex-col gap-2">
          <div
            key={caption.key}
            role="status"
            aria-live="polite"
            className={`animate-pop-in flex items-center gap-2 px-3 py-2.5 rounded-2xl border text-sm sm:text-base font-black leading-snug ${captionCls[caption.tone]}`}
          >
            {caption.tone === 'paid' ? (
              <HandCoins className="w-5 h-5 shrink-0" aria-hidden />
            ) : caption.tone === 'climax' ? (
              <Drum className="w-5 h-5 shrink-0" aria-hidden />
            ) : caption.tone === 'safe' ? (
              <CircleCheck className="w-5 h-5 shrink-0" aria-hidden />
            ) : (
              <Target className="w-5 h-5 shrink-0 text-rose-500" aria-hidden />
            )}
            <span className="min-w-0 break-keep">{caption.text}</span>
          </div>

          <ol
            className="bg-white/95 rounded-2xl border border-amber-200 p-2 grid grid-cols-2 md:grid-cols-1 gap-1 content-start"
            aria-label="실시간 순위"
          >
            {rows.map((p) => {
              const id = p.participant.id;
              const out = snap.out[id];
              const isPaid = lockedId === id;
              const isFinalist = spotlight && finalists.some((f) => f.participant.id === id);
              const isHot = hotId === id;
              const underPointer = !out && !isPaid && spinning && snap.slow && snap.pointed === id;
              const rank = out?.rank ?? (isPaid ? target : 0);
              const fade = spotlight && !isFinalist && !isPaid;
              return (
                <li
                  key={id}
                  className={`flex items-center gap-2 px-2 py-1.5 rounded-xl text-xs sm:text-sm transition-colors ${
                    isPaid
                      ? 'bg-rose-600 text-white'
                      : isHot
                        ? 'bg-rose-100 ring-2 ring-rose-400'
                        : isFinalist
                          ? 'bg-amber-50 ring-2 ring-amber-400'
                          : out?.kind === 'safe'
                            ? 'bg-emerald-50'
                            : out
                              ? 'bg-slate-100'
                              : 'bg-amber-50/60'
                  } ${fade ? 'opacity-45' : ''}`}
                >
                  <span
                    className={`w-8 text-center font-black tabular-nums ${
                      isPaid
                        ? 'text-white'
                        : out?.kind === 'safe'
                          ? 'text-emerald-600'
                          : out
                            ? 'text-slate-500'
                            : 'text-slate-400'
                    }`}
                  >
                    {rank ? `${rank}등` : '–'}
                  </span>
                  <span aria-hidden className={out?.kind === 'out' ? 'grayscale opacity-60' : ''}>
                    {emojiOf(p.participant)}
                  </span>
                  <span
                    className={`font-bold truncate flex-1 ${isPaid ? 'text-white' : out?.kind === 'out' ? 'text-slate-500' : 'text-slate-800'}`}
                  >
                    {p.participant.name}
                  </span>
                  <span
                    className={`shrink-0 flex items-center gap-0.5 text-[11px] sm:text-xs font-bold ${
                      isPaid
                        ? 'text-white'
                        : underPointer
                          ? 'text-rose-600'
                          : out?.kind === 'safe'
                            ? 'text-emerald-700'
                            : out
                              ? 'text-slate-500'
                              : 'text-amber-700'
                    }`}
                  >
                    {isPaid ? (
                      <>
                        <HandCoins className="w-3.5 h-3.5" aria-hidden />
                        당첨
                      </>
                    ) : underPointer ? (
                      <>
                        <Target className="w-3 h-3" aria-hidden />
                        바늘
                      </>
                    ) : out?.kind === 'safe' ? (
                      <>
                        <CircleCheck className="w-3 h-3" aria-hidden />
                        통과
                      </>
                    ) : out ? (
                      '탈락'
                    ) : (
                      '남음'
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </GameShell>
  );
};
