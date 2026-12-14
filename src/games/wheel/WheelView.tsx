import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CircleCheck, CircleX, Drum, HandCoins, Target } from 'lucide-react';
import { GameViewProps } from '../../types';
import type { Mood } from '../../data/roster';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { gameNow } from '../../utils/pause';
import { resolveTargetRank } from '../../utils/rank';
import { groupWord } from '../../data/betItems';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { StageBoard, StageCard, StageLayout, type StageRow, type StageTone } from '../stage/Stage';
import { celebrate, useElementSize, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { WheelEvent, WheelGame, WheelKind, WheelPhase } from './engine';
import { meta } from './meta';
import {
  BULBS,
  FACE,
  GuestStage,
  OUTLINE,
  PALETTE,
  PEG,
  PIVOT,
  RIM,
  Snack,
  TAU,
  WheelFrame,
  WheelPlinth,
  WheelPointer,
  WheelStand,
  WheelSvg,
  emWidth,
  fitText,
  sceneOf,
  seatOf,
  slicePath,
} from './WheelArt';

const DEG = 180 / Math.PI;
const KIND_LABEL: Record<WheelKind, string> = { safe: '통과', out: '탈락' };
/** Below this share of the start speed the wheel counts as slow: the camera closes in and faces tense up */
const SLOW = 0.3;
/** How close the camera gets at a stop: [earlier spins, final spin] on a wide field and on a phone */
const ZOOM = { wide: [1.08, 1.22], tall: [1.05, 1.16] } as const;
/** While the wheel is fast the person at the pointer changes at most this often (ms) */
const GUEST_EVERY = 95;
/** A peg pushes the pointer from this many radians before it passes, up to this many degrees */
const PEG_REACH = 0.15;
const PEG_PUSH = 27;
/** Seconds a removed slice takes to drop out of sight */
const FALL = 0.95;
/** Seconds the rim's bulbs take to light up one after another at a stop */
const LIGHT_UP = 0.65;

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
  /** count+1 names left: from the pause before the final spin to the end */
  climax: boolean;
  /** Final spin is under way (not the pause) */
  finalSpin: boolean;
  /** Under the pointer; followed only while the wheel is slow and at a stop */
  pointed: string;
  /** Spinning slower than `SLOW` */
  slow: boolean;
  /** What the current spin hands out */
  stake?: { rank: number; kind: WheelKind };
  out: Record<string, Stop>;
  lastStop?: Stop;
}

/**
 * Names for a pill: all of them, or the first and how many more when they run long. On a phone long names are cut
 * too, so the HUD keeps its two lines and the field its place.
 */
function shortNames(names: string[], wide: boolean) {
  const all = names.join('·');
  if (names.length > 1 && emWidth(all) > (wide ? 12 : 5))
    return `${wide ? names[0] : fitText(names[0], 3, 1, 1).text} 외 ${names.length - 1}명`;
  return wide ? all : fitText(all, 5, 1, 1).text;
}

export const WheelView: React.FC<GameViewProps> = ({ participants, targetRank, targetCount, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);
  const { byId, nameOf } = usePlayers(participants);

  const n = participants.length;
  const target = resolveTargetRank(targetRank, n);

  const gameRef = useRef<WheelGame | null>(null);
  if (!gameRef.current) gameRef.current = new WheelGame(participants, target, undefined, targetCount);
  const game = gameRef.current;
  /** Names the spins leave on the wheel: they pay together */
  const betCount = game.count;
  const multi = betCount > 1;
  /** The bet in words: 3등, 꼴등, 1·2등, 꼴등 2명 */
  const betWord = groupWord(target, betCount, n);

  const [snap, setSnap] = useState<Snapshot>(() => ({
    round: 0,
    alive: n,
    phase: game.phase,
    climax: false,
    finalSpin: false,
    pointed: '',
    slow: false,
    stake: game.stake ?? undefined,
    out: {},
  }));
  const [elapsed, setElapsed] = useState(0);
  /** The bet rank holders once the final spin settles them */
  const [lockedIds, setLockedIds] = useState<string[]>([]);

  const fieldRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(fieldRef, { w: 868, h: 590 });
  const scene = useMemo(() => sceneOf(size.w, size.h), [size.w, size.h]);
  const sceneRef = useLatest(scene);

  const cameraRef = useRef<HTMLDivElement>(null);
  const veilRef = useRef<HTMLDivElement>(null);
  const rotorRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<HTMLDivElement>(null);
  const pieceRef = useRef<HTMLDivElement>(null);
  const piecePathRef = useRef<SVGPathElement>(null);
  const guestBoxRef = useRef<HTMLDivElement>(null);
  const pathEls = useRef(new Map<string, SVGPathElement | null>()).current;
  const pegEls = useRef(new Map<string, SVGGElement | null>()).current;
  const unitEls = useRef(new Map<string, HTMLDivElement | null>()).current;
  const unitNameEls = useRef(new Map<string, HTMLDivElement | null>()).current;
  const guestEls = useRef(new Map<string, HTMLDivElement | null>()).current;
  const nameEls = useRef(new Map<string, HTMLDivElement | null>()).current;
  const bulbEls = useRef<(HTMLDivElement | null)[]>([]);
  /** Per-frame step and draw, built once by the layout effect below (they share its closure state) */
  const frameRef = useRef<(dt: number, ts: number) => void>(() => {});
  const drawRef = useRef<(dt: number, ts: number) => void>(() => {});

  // layout effect: the wheel gets its first pose before the first paint
  useLayoutEffect(() => {
    const g = gameRef.current!;
    const reduce = prefersReducedMotion();
    let lastUi = 0;
    let lastTick = 0;
    let done = false; // n<=1 starts finished; update() still has to emit the finish event
    let locked = false;
    let stopRoll: (() => void) | null = null;
    /** Pointer deflection (degrees, the way the wheel turns) and its speed once a peg lets go */
    let bend = 0;
    let bendV = 0;
    let zoom = 1;
    /** Camera shift (px) that keeps the final pick, high or low on the zoomed wheel, inside the field */
    let pan = 0;
    /** Seconds (game time) since the last stop, for the bulbs and the person's reaction */
    let sinceStop = -1;
    let chase = 0;
    let guest = '';
    let guestAt = 0;
    let guestWide: boolean | undefined;
    /** Kick of the person at the pointer when a slow wheel slips over one more border */
    let kick = 0;
    /** The picked slice, off the wheel: its angle on screen and how long it has been dropping (-1 = still held) */
    let piece: { id: string; mid: number; r: number; s: number; t: number } | null = null;
    /** Distance and size of every character, eased toward `seatOf` as slices go */
    const seats = new Map<string, { r: number; s: number }>();

    const lock = (ids: string[]) => {
      if (locked || !ids.length) return;
      locked = true;
      setLockedIds(ids);
      later(() => sound.playBusted(), 350);
    };
    const speedUp = () => (fastRef.current ? 2 : 1);

    const handle = (e: WheelEvent, ts: number) => {
      if (e.type === 'climax') {
        // Heartbeat while the last names wait for the final spin
        sound.playDangerSwap();
        sinceStop = -1;
        const beat = 520 / speedUp();
        later(() => sound.playThud(0.5), beat);
        later(() => sound.playThud(0.7), beat * 1.45);
        setSnap((s) => ({
          ...s,
          climax: true,
          finalSpin: false,
          phase: 'lead',
          lastStop: undefined,
          stake: g.stake ?? undefined,
        }));
      } else if (e.type === 'round') {
        sound.playWhoosh();
        sinceStop = -1;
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
        const slow = 1 - e.speed;
        // the peg lets go: the pointer snaps back past the middle
        bendV -= 160 + slow * 260;
        if (e.speed < SLOW) kick = 1;
        if (ts - lastTick > 32) {
          lastTick = ts;
          sound.playBeep(760 + slow * 760, 0.035, 'square', 0.025 + slow * 0.035);
          if (g.deciding && e.speed < SLOW) sound.playThud(0.35);
        }
      } else if (e.type === 'stop') {
        stopRoll?.();
        stopRoll = null;
        if (e.deciding) sound.playReveal();
        else if (e.kind === 'safe') sound.playFinishLine(true);
        else sound.playFinishLine(false);
        sinceStop = 0;
        const sl = g.slices().find((s) => s.id === e.victim)!;
        const start = sl.start + g.angle + sceneRef.current.at;
        piece = { id: e.victim, mid: start + sl.width / 2, ...seatOf(g.slices().length), t: -1 };
        piecePathRef.current?.setAttribute('d', slicePath(start, sl.width));
        // set here, not by the render: the next spin starts (and forgets this stop) while the piece still falls
        const seat = g.players.find((p) => p.participant.id === e.victim)?.seat ?? 0;
        piecePathRef.current?.setAttribute('fill', PALETTE[seat % PALETTE.length]);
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
        if (piece) piece.t = 0;
        // The final removal hands the wheel to the ones left: the bet ranks are decided now
        if (e.left) lock(e.left);
        setSnap((s) => ({ ...s, phase: 'remove' }));
      } else if (e.type === 'finish') {
        done = true;
        if (e.left) lock(e.left);
        setSnap((s) => ({ ...s, phase: 'done', alive: g.alive.length }));
        later(() => celebrate({ particles: 90, originY: 0.6, spread: 80 }), 300);
        later(() => onFinishRef.current(g.results()), n > 1 ? 2000 : 1600);
      }
    };

    /** Poses a character and its name; names lie over every character, the picked slice's pair over the piece */
    const place = (id: string, transform: string, opacity: number, picked: boolean) => {
      for (const [els, z] of [
        [unitEls, picked ? 4 : 1],
        [unitNameEls, picked ? 5 : 2],
      ] as const) {
        const el = els.get(id);
        if (!el) continue;
        if (transform) el.style.transform = transform;
        el.style.opacity = String(opacity);
        el.style.zIndex = String(z);
      }
    };

    const draw = (dt: number, ts: number) => {
      const sc = sceneRef.current;
      const { u } = sc;
      const sdt = dt * speedUp();
      const slices = g.slices();
      const turn = g.angle + sc.at;
      if (rotorRef.current) rotorRef.current.style.transform = `rotate(${(turn * DEG).toFixed(3)}deg)`;

      // camera: closes in on the pointer as the wheel slows down, holds through the stop, backs off for the next spin
      const [near, nearest] = sc.wide ? ZOOM.wide : ZOOM.tall;
      const creep = g.phase === 'spin' ? Math.max(0, 1 - g.speed / SLOW) : g.phase === 'reveal' ? 1 : 0;
      const goal = reduce ? 1 : 1 + ((g.deciding ? nearest : near) - 1) * creep ** 1.4;
      zoom += (goal - zoom) * Math.min(1, sdt * (goal < zoom ? 5 : 7));
      const panTo =
        piece && g.deciding && g.phase === 'reveal' && sc.wide && !reduce
          ? Math.cos(piece.mid) * piece.r * u * 0.45
          : 0;
      pan += (panTo - pan) * Math.min(1, sdt * 6);
      if (cameraRef.current)
        cameraRef.current.style.transform = `translateY(${pan.toFixed(1)}px) scale(${zoom.toFixed(4)})`;
      if (veilRef.current) veilRef.current.style.opacity = Math.min(1, (zoom - 1) * 4).toFixed(3);

      // slices and pegs: redrawn only while a removal re-divides the wheel
      for (const s of slices) {
        const d = slicePath(s.start, s.width);
        const path = pathEls.get(s.id);
        if (path && path.getAttribute('d') !== d) {
          path.setAttribute('d', d);
          pegEls.get(s.id)?.setAttribute('transform', `rotate(${(s.start * DEG).toFixed(2)})`);
        }
      }
      const onWheel = new Set(slices.map((s) => s.id));
      for (const [id, path] of pathEls) if (path && !onWheel.has(id)) path.setAttribute('d', '');
      for (const [id, peg] of pegEls) if (peg) peg.style.opacity = onWheel.has(id) && slices.length > 1 ? '1' : '0';

      // the picked slice: held out over the rim through the reveal, then it drops off the wheel, character and all
      let drop = { x: 0, y: 0, rot: 0, scale: 1, opacity: 1 };
      if (piece) {
        if (piece.t >= 0) piece.t += sdt;
        const t = Math.max(0, piece.t);
        const pop = reduce ? 0 : Math.min(1, (piece.t < 0 ? g.phaseProgress : 1) * 7);
        const out = 9 * u * pop * (2 - pop);
        const far = sc.h;
        drop = {
          x: Math.sin(piece.mid) * out - (reduce || !sc.wide ? 0 : far * 0.1 * t),
          y: -Math.cos(piece.mid) * out + (reduce ? 0 : far * (1.9 * t * t - 0.42 * t)),
          rot: reduce ? 0 : (sc.wide ? -70 : 60) * t,
          scale: 1 + 0.06 * pop,
          // with less motion it stays in its place, so it is gone before the wheel turns under it
          opacity: reduce ? Math.max(0, 1 - t / 0.35) : Math.max(0, Math.min(1, (FALL - t) / 0.3)),
        };
        const px = Math.sin(piece.mid) * piece.r * u;
        const py = -Math.cos(piece.mid) * piece.r * u;
        if (pieceRef.current) {
          pieceRef.current.style.transform = `translate(${px + drop.x}px, ${py + drop.y}px) rotate(${drop.rot}deg) scale(${drop.scale}) translate(${-px}px, ${-py}px)`;
          pieceRef.current.style.opacity = String(drop.opacity);
        }
        if (piece.t > FALL) piece = null;
      } else if (pieceRef.current) pieceRef.current.style.opacity = '0';

      // characters ride the wheel but stay upright, like the cabins of a big wheel
      const staying = g.phase === 'remove' ? slices.length - 1 : slices.length;
      const to = seatOf(staying);
      for (const s of slices) {
        if (piece?.id === s.id) continue;
        let seat = seats.get(s.id);
        if (!seat) seats.set(s.id, (seat = { ...to }));
        const k = reduce ? 1 : Math.min(1, sdt * 8);
        seat.r += (to.r - seat.r) * k;
        seat.s += (to.s - seat.s) * k;
        const a = s.start + s.width / 2 + turn;
        const hop = done && !reduce ? Math.abs(Math.sin(ts / 170)) * 5 * u : 0;
        place(
          s.id,
          `translate(${(Math.sin(a) * seat.r * u).toFixed(2)}px, ${(-Math.cos(a) * seat.r * u - hop).toFixed(2)}px) scale(${seat.s.toFixed(4)})`,
          1,
          false,
        );
      }
      for (const id of unitEls.keys()) {
        if (piece?.id === id) {
          const px = Math.sin(piece.mid) * piece.r * u + drop.x;
          const py = -Math.cos(piece.mid) * piece.r * u + drop.y;
          place(
            id,
            `translate(${px}px, ${py}px) rotate(${drop.rot}deg) scale(${piece.s * drop.scale})`,
            drop.opacity,
            true,
          );
        } else if (!onWheel.has(id)) place(id, '', 0, false);
      }

      // pointer: the next peg pushes it along, then it springs back; it stays bent when the wheel dies on a peg
      let push = 0;
      if (slices.length > 1 && (g.phase === 'spin' || g.phase === 'reveal')) {
        const phi = ((-g.angle % TAU) + TAU) % TAU;
        const s = slices.find((x) => phi < x.start + x.width) ?? slices[slices.length - 1];
        const reach = Math.min(PEG_REACH, s.width * 0.4);
        push = Math.max(0, 1 - (phi - s.start) / reach) * PEG_PUSH;
      }
      bendV += (-bend * 900 - bendV * 13) * Math.min(dt, 0.02);
      bend = Math.max(-16, Math.min(PEG_PUSH, bend + bendV * Math.min(dt, 0.02)));
      if (push > bend) {
        bend = push;
        bendV = 0;
      }
      if (pointerRef.current)
        pointerRef.current.style.transform = `rotate(${(sc.at * DEG).toFixed(2)}deg) translateY(${-PIVOT * u}px) rotate(${(reduce ? 0 : -bend).toFixed(2)}deg) translateY(${PIVOT * u}px)`;

      // rim bulbs: chase while spinning (faster in the final), then light up one by one from the pointer at a stop
      const climaxNow = g.deciding && g.phase !== 'done';
      if (sinceStop >= 0) sinceStop += sdt;
      if (!reduce && (g.phase === 'spin' || (climaxNow && g.phase === 'lead')))
        chase += sdt * (climaxNow ? 15 : 6 + g.speed * 12);
      const step = Math.floor(chase);
      const lit = reduce ? 1 : sinceStop / LIGHT_UP;
      bulbEls.current.forEach((b, i) => {
        if (!b) return;
        const away = Math.min(i, BULBS - i) / (BULBS / 2);
        const on =
          g.phase === 'done' || (sinceStop >= 0 ? away <= lit : (i - step + BULBS * 999) % (climaxNow ? 4 : 2) === 0);
        const v = on ? '1' : '0';
        if (b.style.opacity !== v) b.style.opacity = v;
      });

      // the person the pointer is on
      const want = locked ? '' : g.phase === 'reveal' || g.phase === 'remove' ? g.victim : g.pointed();
      // the two layouts have name tags of their own: a turned phone starts with blank ones
      if (sc.wide !== guestWide || (want !== guest && (g.speed < SLOW || ts - guestAt > GUEST_EVERY))) {
        guestWide = sc.wide;
        guest = want;
        guestAt = ts;
        for (const els of [guestEls, nameEls])
          for (const [id, el] of els) if (el) el.style.opacity = id === want ? '1' : '0';
      }
      kick *= Math.exp(-dt * 9);
      if (guestBoxRef.current) {
        let y = 0;
        let rot = 0;
        if (!reduce && sinceStop >= 0 && !locked) {
          const t = Math.min(sinceStop, 1.6);
          if (g.players.find((p) => p.participant.id === g.victim)?.kind === 'safe') y = -Math.abs(Math.sin(t * 7)) * 7;
          else rot = Math.sin(t * 16) * 5 * Math.exp(-t * 2);
        } else if (!reduce && locked) y = -Math.abs(Math.sin(ts / 190)) * 5;
        guestBoxRef.current.style.transform = `translateY(${y.toFixed(2)}%) rotate(${rot.toFixed(2)}deg) scale(${(1 + (reduce ? 0 : kick * 0.09)).toFixed(3)})`;
      }
    };
    drawRef.current = draw;

    frameRef.current = (dt: number, ts: number) => {
      if (startedRef.current && !done) {
        for (const e of g.update(dt * speedUp())) handle(e, ts);
        if (ts - lastUi > 100 || done) {
          lastUi = ts;
          setElapsed(g.elapsed);
        }
        if (g.phase === 'spin') {
          const slow = g.speed < SLOW;
          const pointed = slow ? g.pointed() : '';
          setSnap((s) => (s.pointed === pointed && s.slow === slow ? s : { ...s, pointed, slow }));
        }
      }
      draw(dt, ts);
    };

    return () => stopRoll?.();
    // game/targetRank/targetCount are fixed for the lifetime of this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // posed before the first paint and again whenever the field resizes
  useLayoutEffect(() => drawRef.current(0, gameNow()), [size.w, size.h]);
  // the loop also draws before GO and after the finish (pointer, bulbs, the last slice dropping)
  useGameLoop((dt, ts) => frameRef.current(dt, ts), true);

  // ---- derived UI ----
  const spinning = started && snap.phase === 'spin';
  /** From the pause before the final spin until the result */
  const spotlight = snap.climax && n > 1;
  const decided = lockedIds.length > 0;
  const finalists = spotlight ? game.players.filter((p) => p.alive || p.participant.id === snap.lastStop?.id) : [];
  /** Finalists the pointer is not on: they pay if it stops now */
  const otherFinalists = finalists.filter((p) => p.participant.id !== snap.pointed && p.alive);
  /** Spins left until the bet ranks are decided (the final spin decides them) */
  const spinsLeft = Math.max(0, snap.alive - betCount);
  const paid = new Set(lockedIds);
  /** The bet holds the last ranks (꼴등, 꼴등 k명): every stop is 통과 */
  const lastBand = target + betCount - 1 >= n;
  /** What staying on the wheel to the end means */
  const stayWin = multi
    ? lastBand
      ? `남는 ${betCount}명 당첨`
      : `남는 ${betCount}명이 ${betWord} 당첨`
    : `남으면 ${betWord} 당첨`;

  const rule =
    n <= 1
      ? '혼자 참가하면 바로 결정'
      : lastBand
        ? `바늘이 멈추면 통과, 끝까지 ${multi ? stayWin : '남으면 당첨'}`
        : target === 1
          ? `바늘이 멈추면 탈락, 끝까지 ${stayWin}`
          : `${n - target - betCount + 1}명 탈락 뒤 ${target - 1}명 통과, ${stayWin}`;

  /** The stop on show: from the moment the wheel stands still until the slice is gone */
  const stopped = snap.lastStop && (snap.phase === 'reveal' || snap.phase === 'remove') ? snap.lastStop : undefined;

  let danger: React.ReactNode = null;
  if (decided) {
    danger = <DangerPill locked label="당첨 확정:" name={shortNames(lockedIds.map(nameOf), scene.wide)} />;
  } else if (spotlight && (stopped || (spinning && snap.slow))) {
    danger = (
      <DangerPill
        locked={false}
        pulse
        label="지금 멈추면 당첨:"
        name={shortNames(
          otherFinalists.map((p) => p.participant.name),
          scene.wide,
        )}
      />
    );
  } else if (spotlight) {
    danger = (
      <DangerPill
        locked={false}
        pulse
        label={scene.wide ? '끝까지' : '마지막 판'}
        name={scene.wide ? stayWin : `${betWord} 당첨 결정`}
      />
    );
  } else if (started && n > 1 && spinsLeft > 0) {
    danger = (
      <div className="stage-chip">
        {betWord} 당첨 결정까지 {spinsLeft}판
      </div>
    );
  }

  // The sign over the person: what a stop means for them, then what it made of them
  const stake = snap.stake ? `${snap.stake.rank}등 ${KIND_LABEL[snap.stake.kind]}` : '';
  const sign: { key: string; tone: StageTone | 'final'; icon: React.ReactNode; small: string; big: string } = decided
    ? {
        key: 'paid',
        tone: 'pay',
        icon: <HandCoins aria-hidden />,
        small: n <= 1 ? '혼자 참가' : `끝까지 남은 ${multi ? `${betCount}명` : '사람'}`,
        big: `${betWord} 당첨!`,
      }
    : stopped
      ? {
          key: `stop${stopped.outNo}`,
          tone: stopped.kind,
          icon: stopped.kind === 'safe' ? <CircleCheck aria-hidden /> : <CircleX aria-hidden />,
          small: '바늘이 멈춘 사람',
          big: `${stopped.rank}등 ${KIND_LABEL[stopped.kind]}${stopped.kind === 'safe' ? '!' : ''}`,
        }
      : spotlight && spinning && snap.slow
        ? { key: 'creep', tone: 'final', icon: <Drum aria-hidden />, small: '멈춘다… 멈춘다…', big: stake }
        : {
            key: `stake${snap.round}`,
            tone: spotlight ? 'final' : 'idle',
            icon: <Target aria-hidden />,
            small: n <= 1 ? '혼자 참가하면' : '바늘이 멈추면',
            big: n <= 1 ? '바로 결정' : stake,
          };
  const signCls: Record<typeof sign.tone, string> = {
    idle: 'bg-slate-950/80 border-amber-400 text-white',
    turn: 'bg-slate-950/80 border-amber-400 text-white',
    final: 'bg-slate-950/90 border-amber-300 text-amber-300',
    safe: 'bg-emerald-700 border-emerald-300 text-white',
    out: 'bg-slate-600 border-slate-300 text-white',
    pay: 'bg-rose-600 border-rose-200 text-white',
  };

  /** Face of a character: calm on the turning wheel, tense when the slow pointer is on it, then what it got */
  const moodOf = (id: string): Mood => {
    if (paid.has(id)) return 'sweat';
    const out = snap.out[id];
    if (out) return out.kind === 'safe' ? 'happy' : 'dizzy';
    return spinning && snap.slow && snap.pointed === id ? 'shock' : 'normal';
  };
  /** Bet rank a holder took (ranks among the ones left follow seat order) */
  const rankOf = (id: string) =>
    snap.out[id]?.rank ?? (paid.has(id) ? (game.players.find((p) => p.participant.id === id)?.rank ?? target) : 0);

  // live ranking: still on the wheel first (seat order), then those decided (best rank first)
  const boardRows: StageRow[] = [...game.players]
    .sort((a, b) => {
      const ra = rankOf(a.participant.id);
      const rb = rankOf(b.participant.id);
      if (!ra && !rb) return a.seat - b.seat;
      if (!ra) return -1;
      if (!rb) return 1;
      return ra - rb;
    })
    .map(({ participant: p }) => {
      const out = snap.out[p.id];
      const rank = rankOf(p.id);
      const under = spinning && snap.slow && snap.pointed === p.id;
      const tone: StageTone = paid.has(p.id) ? 'pay' : out ? out.kind : under ? 'turn' : 'idle';
      return {
        participant: p,
        rank: rank ? `${rank}등` : undefined,
        status: paid.has(p.id) ? '당첨' : out ? KIND_LABEL[out.kind] : under ? '바늘' : '남음',
        tone,
        mood: moodOf(p.id),
      };
    });

  // ---- sizes ----
  const { wide, u, cx, cy, tip, guest } = scene;
  /** Character box on the wheel at size 1 (`seatOf`) and its name */
  const unit = 84 * u;
  const unitFont = 14.8 * u;
  /** The stage's smallest text, and what a name needs to keep it at the size its slice leaves */
  const textMin = wide ? 16 * Math.max(0.85, u / 2.45) : 11.5;
  const unitMin = textMin / seatOf(Math.max(2, snap.alive)).s;
  const guestSize = wide ? Math.min(guest.w * 1.12, guest.h * 0.52) : guest.h * 0.96;
  const ground = wide ? guest.h * 0.8 : guest.h * 0.95;
  const nameFont = wide ? 17.5 * u : 26;
  const nameW = wide ? guest.w * 0.92 : guest.w * 0.44;
  const lockedPeople = lockedIds.map((id) => byId.get(id)!).filter(Boolean);

  const plate = 'px-[0.45em] py-[0.08em] rounded-[0.35em] bg-slate-950/80 text-white font-black whitespace-nowrap';
  const signBig = Math.min(
    wide ? guest.h * 0.066 : 24,
    (guest.w * (wide ? 0.72 : 0.36)) / Math.max(1, emWidth(sign.big)),
  );
  const signSmall = Math.max(signBig * 0.48, wide ? textMin : 13);

  const signBoard = (
    <div
      key={sign.key}
      role="status"
      aria-live="polite"
      className={`animate-pop-in inline-flex flex-col items-center rounded-[0.5em] border-[0.1em] px-[0.5em] py-[0.16em] font-black leading-tight whitespace-nowrap ${signCls[sign.tone]}`}
      style={{ fontSize: signBig }}
    >
      <span className="opacity-90" style={{ fontSize: signSmall }}>
        {sign.small}
      </span>
      <span className="flex items-center gap-[0.25em] [&>svg]:w-[1em] [&>svg]:h-[1em] [&>svg]:shrink-0">
        {sign.icon}
        {sign.big}
      </span>
      {(decided || stopped) && (
        <span className="sr-only">{decided ? lockedIds.map(nameOf).join(', ') : nameOf(stopped?.id)}</span>
      )}
    </div>
  );

  const namePlates = (
    <>
      {participants.map((p) => {
        const f = fitText(p.name, nameW, nameFont, nameFont * 0.5);
        return (
          <div
            key={p.id}
            ref={(el) => {
              nameEls.set(p.id, el);
            }}
            className={`absolute inset-x-0 top-0 flex ${wide ? 'justify-center' : ''}`}
            style={{ opacity: 0, fontSize: f.fs, willChange: 'opacity' }}
          >
            <span className={plate}>{f.text}</span>
          </div>
        );
      })}
      {decided && (
        <div
          className={`absolute inset-x-0 top-0 flex flex-wrap gap-1 ${wide ? 'justify-center' : ''} ${wide && multi ? '-mt-[6%]' : ''}`}
        >
          {lockedPeople.map((p) => {
            const f = fitText(p.name, nameW, multi ? nameFont * (wide ? 0.5 : 0.6) : nameFont, nameFont * 0.5);
            return (
              <span key={p.id} className={plate} style={{ fontSize: f.fs, background: '#be123c' }}>
                {f.text}
              </span>
            );
          })}
        </div>
      )}
    </>
  );

  return (
    <GameShell
      game={meta}
      mood={decided ? 'win' : spotlight ? 'final' : 'calm'}
      count={count}
      goText="돌림판 돌리기!"
      elapsed={elapsed}
      remaining={{ left: snap.alive, total: n, label: '돌림판 위' }}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        // not on a phone: one more chip would add a line and push the field down
        snap.round > 0 || spotlight ? (
          <span className="hidden sm:contents">
            <span className="stage-chip" data-tone={spotlight ? 'final' : undefined}>
              {spotlight ? '마지막 판' : `${snap.round}판째`}
            </span>
          </span>
        ) : null
      }
      danger={danger}
    >
      <StageLayout
        phoneHeight="min(120vw, 56dvh)"
        board={
          // over the wheel when the camera closes in
          <div className="relative z-10 grid min-h-0 grid-rows-[minmax(0,1fr)]">
            <StageBoard rows={boardRows} note={rule} />
          </div>
        }
      >
        <div ref={fieldRef} className="absolute inset-0">
          {/* camera: everything on the wheel's stand, scaled around the pointer's tip */}
          <div
            ref={cameraRef}
            className="absolute inset-0"
            style={{ transformOrigin: `${tip.x}px ${tip.y}px`, willChange: 'transform' }}
            role="img"
            aria-label={`돌림판: ${game.alive.map((p) => p.participant.name).join(', ')}`}
          >
            <div className="absolute w-0 h-0" style={{ left: cx, top: cy }}>
              <WheelStand u={u} />
              <div ref={rotorRef} className="absolute w-0 h-0" style={{ willChange: 'transform' }}>
                <WheelSvg u={u}>
                  <defs>
                    <radialGradient id="wheel-face" gradientUnits="userSpaceOnUse" cx="0" cy="0" r={FACE}>
                      <stop offset="0.15" stopColor="#1B0620" stopOpacity="0.45" />
                      <stop offset="0.6" stopColor="#1B0620" stopOpacity="0" />
                      <stop offset="0.85" stopColor="#FFFFFF" stopOpacity="0.16" />
                    </radialGradient>
                  </defs>
                  <circle r={FACE} fill="#180B26" />
                  {game.players.map(({ participant: p, seat }) => (
                    <path
                      key={p.id}
                      ref={(el) => {
                        pathEls.set(p.id, el);
                      }}
                      fill={snap.lastStop?.id === p.id ? '#180B26' : PALETTE[seat % PALETTE.length]}
                      stroke="#FFE9B8"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    />
                  ))}
                  <circle r={FACE} fill="url(#wheel-face)" />
                  {game.players.map(({ participant: p }) => (
                    <g
                      key={p.id}
                      ref={(el) => {
                        pegEls.set(p.id, el);
                      }}
                    >
                      <circle cy={-PEG} r="3.1" fill="#6E3A0A" />
                      <circle cy={-PEG - 0.5} r="2.5" fill="#FFE9A8" />
                    </g>
                  ))}
                </WheelSvg>
              </div>
              {/* everything but the picked slice dims */}
              <div
                className="absolute rounded-full bg-slate-950 transition-opacity duration-200"
                style={{
                  left: -FACE * u,
                  top: -FACE * u,
                  width: 2 * FACE * u,
                  height: 2 * FACE * u,
                  opacity: stopped && !decided ? 0.45 : 0,
                }}
              />
              <WheelFrame u={u} />
              {Array.from({ length: BULBS }, (_, i) => {
                const a = (i / BULBS) * TAU + scene.at;
                const r = ((FACE + RIM) / 2) * u;
                const d = 13 * u;
                return (
                  <div
                    key={i}
                    ref={(el) => {
                      bulbEls.current[i] = el;
                    }}
                    className="absolute rounded-full"
                    style={{
                      left: Math.sin(a) * r - d / 2,
                      top: -Math.cos(a) * r - d / 2,
                      width: d,
                      height: d,
                      background:
                        'radial-gradient(circle, #FFFDF0 0 18%, #FFE38A 26%, rgba(255,196,72,0.55) 38%, rgba(255,196,72,0) 70%)',
                    }}
                  />
                );
              })}
              <WheelPlinth u={u} />
              <div
                ref={pieceRef}
                className="absolute w-0 h-0 z-[3] opacity-0 pointer-events-none"
                style={{ willChange: 'transform, opacity' }}
              >
                <WheelSvg u={u}>
                  <path ref={piecePathRef} stroke="#FFFFFF" strokeWidth="3" strokeLinejoin="round" />
                </WheelSvg>
              </div>
              {game.players.map(({ participant: p }) => (
                <div
                  key={p.id}
                  ref={(el) => {
                    unitEls.set(p.id, el);
                  }}
                  className="absolute w-0 h-0"
                  style={{ willChange: 'transform, opacity' }}
                >
                  <div
                    className={`absolute transition-opacity duration-200 ${snap.out[p.id]?.kind === 'out' ? 'grayscale' : ''}`}
                    style={{
                      left: -unit / 2,
                      top: -unit * 0.58,
                      width: unit,
                      height: unit,
                      opacity: stopped && !decided && stopped.id !== p.id ? 0.5 : 1,
                    }}
                  >
                    <Snack p={p} mood={moodOf(p.id)} crown={paid.has(p.id) && target === 1 && !multi} />
                  </div>
                </div>
              ))}
              {game.players.map(({ participant: p }) => {
                const f = fitText(p.name, 88 * u, unitFont, unitMin);
                return (
                  <div
                    key={p.id}
                    ref={(el) => {
                      unitNameEls.set(p.id, el);
                    }}
                    className="absolute w-0 h-0"
                    style={{ willChange: 'transform, opacity' }}
                  >
                    <span
                      className="absolute -translate-x-1/2 font-black text-white whitespace-nowrap leading-none"
                      style={{ ...OUTLINE, top: unit * 0.26, left: 0, fontSize: f.fs }}
                    >
                      {f.text}
                    </span>
                  </div>
                );
              })}
              <div ref={pointerRef} className="absolute w-0 h-0 z-[6]" style={{ willChange: 'transform' }}>
                <WheelSvg u={u}>
                  <WheelPointer />
                </WheelSvg>
              </div>
            </div>
          </div>

          {/* the zoomed wheel fades out under the standings */}
          {wide && (
            <div
              ref={veilRef}
              className="absolute pointer-events-none opacity-0"
              style={{
                left: size.w - 60 * u,
                width: 400 * u,
                top: -80 * u,
                bottom: -80 * u,
                background: 'linear-gradient(90deg, rgba(13,6,28,0), rgba(13,6,28,0.9) 30%)',
              }}
              aria-hidden
            />
          )}

          {/* the person the pointer is on */}
          <div
            className="absolute pointer-events-none"
            style={{ left: guest.x, top: guest.y, width: guest.w, height: guest.h }}
          >
            {wide && <GuestStage w={guest.w} y={ground} h={guest.h} />}
            <div
              ref={guestBoxRef}
              className="absolute"
              style={{
                left: wide ? (guest.w - guestSize) / 2 : guest.w * 0.47 - guestSize,
                top: ground - guestSize * 0.91,
                width: guestSize,
                height: guestSize,
                transformOrigin: '50% 90%',
              }}
              aria-hidden
            >
              {participants.map((p) => (
                <div
                  key={p.id}
                  ref={(el) => {
                    guestEls.set(p.id, el);
                  }}
                  className="absolute inset-0"
                  style={{ opacity: 0, willChange: 'opacity' }}
                >
                  <Snack p={p} mood={moodOf(p.id)} />
                </div>
              ))}
              {lockedPeople.map((p, i) => {
                const k = lockedPeople.length;
                const s = k === 1 ? 1 : k === 2 ? 0.7 : 0.64;
                // three: two in front, one behind them
                const back = k === 3 && i === 1;
                const x = back ? 0 : k === 3 ? (i - 1) * 0.25 : (i - (k - 1) / 2) * 0.46;
                return (
                  <div
                    key={p.id}
                    className="absolute animate-pop-in"
                    style={{
                      width: guestSize * s,
                      height: guestSize * s,
                      left: guestSize * (0.5 + x - s / 2),
                      top: guestSize * (0.91 - s * 0.91 - (back ? 0.2 : k === 3 ? -0.03 : 0)),
                      zIndex: back ? 0 : 1,
                    }}
                  >
                    <Snack p={p} mood="sweat" crown={target === 1 && !multi} />
                  </div>
                );
              })}
            </div>
            {wide ? (
              <>
                <div className="absolute inset-x-0 flex justify-center" style={{ top: guest.h * 0.01 }}>
                  {signBoard}
                </div>
                <div className="absolute inset-x-0" style={{ top: ground + guest.h * 0.045 }}>
                  {namePlates}
                </div>
              </>
            ) : (
              <div
                className="absolute flex flex-col items-start justify-center gap-1.5"
                style={{ left: guest.w * 0.5, width: nameW, top: 0, height: guest.h * 0.96 }}
              >
                {signBoard}
                <div className="relative w-full" style={{ height: nameFont * 1.5 }}>
                  {namePlates}
                </div>
              </div>
            )}
          </div>

          {/* the pause before the final spin */}
          {spotlight && snap.phase === 'lead' && (
            <div
              className="absolute inset-y-0"
              style={wide ? { left: cx - (RIM + 18) * u, width: 2 * (RIM + 18) * u } : { left: 0, width: size.w }}
            >
              <StageCard
                at="bottom"
                title={
                  <>
                    {wide && <Drum aria-hidden />}
                    <span className="whitespace-nowrap">운명의 마지막 한 바퀴</span>
                  </>
                }
              >
                <span className="flex flex-wrap items-center justify-center gap-x-[0.5em]">
                  {finalists.map((p, i) => (
                    <React.Fragment key={p.participant.id}>
                      {i > 0 && <span className="text-amber-300">vs</span>}
                      <span className="whitespace-nowrap">{p.participant.name}</span>
                    </React.Fragment>
                  ))}
                </span>
              </StageCard>
            </div>
          )}
        </div>
      </StageLayout>
    </GameShell>
  );
};
