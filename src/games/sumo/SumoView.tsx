import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Crown, ShieldCheck, Skull, Swords, Target } from 'lucide-react';
import { GameViewProps } from '../../types';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { gameNow } from '../../utils/pause';
import { resolveTargetRank } from '../../utils/rank';
import { groupWord } from '../../data/betItems';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { StageBoard, StageCall, StageLayout, type StageRow, type StageTone } from '../stage/Stage';
import { celebrate, useElementSize, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { ExitKind, STANDOFF, SumoEvent, SumoGame } from './engine';
import { meta } from './meta';
import { moveLayer } from '../stage/layer';
import { colorOf } from '../../data/roster';

/**
 * The ring lies on the ground, seen from above at an angle: world x runs across the field, world y is squashed. Ring
 * radius 1 takes up to `RING_W` of the field's width and `RING_H` of its height; a tall field (phone) squashes less.
 */
const RING_W = 0.46;
const RING_H = 0.385;
/** Ring centre as a share of the field height: heads and the call line need the room above */
const RING_CY = 0.52;
/** The camera closes in as the ring shrinks, so the last ones fill the field */
const zoomOf = (ring: number) => Math.min(1.9, Math.max(1, ring ** -0.62));
function ringScale(w: number, h: number) {
  const sx = Math.min(RING_W * w, (RING_H * h) / 0.56);
  const sy = Math.min(RING_H * h, sx * 0.85);
  return { sx, sy, cx: w / 2, cy: h * RING_CY };
}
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
/**
 * Escaped bodies (탈출) hop off the penalty ring onto the safe ground round it and stay there cheering: this size
 * (the camera's zoom left out, so the ones still fighting grow past them), this long a hop (sim seconds)
 */
const ESC_SCALE = 0.8;
const ESC_HOP = 0.7;
/** Field share kept clear of escaped bodies at the top and bottom (the call lines) */
const ESC_TOP = 0.13;
const ESC_BOTTOM = 0.14;
/** Gap between name tags (px) */
const TAG_GAP = 3;
/** Inner flames' opacity over one flicker cycle of this many ms */
const FLICKER = [0.15, 1, 0.35, 0.95, 0.15];
const FLICKER_MS = 900;

/**
 * Flame tongues round the rim of the penalty ring, in the ring's svg units. The svg is squashed (its y unit is
 * `sy/sx` of its x unit), so heights are stretched by `k = sx/sy` to stand upright.
 */
function flames(k: number, count: number, height: number, turn: number): string {
  let d = '';
  for (let i = 0; i < count; i++) {
    const a = ((i + turn) / count) * Math.PI * 2;
    const x = Math.cos(a) * 102;
    const y = Math.sin(a) * 102;
    const hgt = height * (0.7 + 0.45 * Math.abs(Math.sin(i * 2.3 + turn * 5))) * k;
    const w = 5;
    // a tongue whose tip curls to one side
    const lean = (i % 2 ? 1 : -1) * w * 0.5;
    const f = (n: number) => n.toFixed(1);
    d +=
      `M${f(x - w)} ${f(y)}C${f(x - w * 1.1)} ${f(y - hgt * 0.5)} ${f(x - w * 0.2 + lean)} ${f(y - hgt * 0.7)} ` +
      `${f(x + lean)} ${f(y - hgt)}C${f(x + w * 0.5 + lean)} ${f(y - hgt * 0.6)} ${f(x + w * 1.1)} ${f(y - hgt * 0.4)} ` +
      `${f(x + w)} ${f(y)}Z`;
  }
  return d;
}

interface OutInfo {
  rank: number;
  outNo?: number;
  kind?: ExitKind;
}

interface Snapshot {
  alive: number;
  out: Record<string, OutInfo>;
  lastOut?: { id: string; rank: number; outNo: number; kind: ExitKind; x: number; y: number; reach: number };
  /** Bodies left in the ring at the end (they take the bet ranks) */
  survivors: string[];
  timeout: boolean;
  /** Alive body closest to the ring edge */
  riskId: string;
  /** Alive body closest to the centre */
  safeId: string;
  sudden: boolean;
  shrinking: boolean;
  /** count+1 left (the final) */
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
      className={`absolute z-30 pointer-events-none flex flex-col items-center px-3 pt-0.5 pb-1 rounded-xl border-[3px] font-black whitespace-nowrap leading-none shadow-lg ${
        safe ? 'bg-emerald-500 border-white text-white' : 'bg-white border-rose-500 text-rose-600'
      }`}
      style={{ left: x, top: y, transform: 'translate(-50%, -50%) rotate(-8deg)', opacity: 0 }}
      aria-hidden
    >
      <span className={`flex items-center gap-1 ${big ? 'text-4xl sm:text-5xl' : 'text-3xl sm:text-4xl'}`}>
        <Icon className="w-[0.8em] h-[0.8em]" strokeWidth={3} />
        {safe ? '탈출!' : '탈락!'}
      </span>
      <span className="text-base sm:text-xl">{rank}등</span>
    </div>
  );
};

export const SumoView: React.FC<GameViewProps> = ({ participants, targetRank, targetCount, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);
  const { nameOf } = usePlayers(participants);

  const n = participants.length;
  const target = resolveTargetRank(targetRank, n);

  const gameRef = useRef<SumoGame | null>(null);
  if (!gameRef.current) gameRef.current = new SumoGame(participants, target, undefined, targetCount);
  /** Bodies left in the ring at the end: they pay together */
  const betCount = gameRef.current.count;
  const multi = betCount > 1;
  /** Bet ranks in words: 꼴등 reads better than "10등" for the last place; 1·2등, 꼴등 2명 for several */
  const tLabel = groupWord(target, betCount, n);

  const [snap, setSnap] = useState<Snapshot>(() => ({
    alive: n,
    out: {},
    survivors: [],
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
  const size = useElementSize(boardRef, { w: 360, h: 360 });
  const view = ringScale(size.w, size.h);
  const viewRef = useLatest(view);
  const shakeRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const slowRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLDivElement>(null);
  const lightRef = useRef<HTMLDivElement>(null);
  const bodyEls = useRef(new Map<string, { wrap: HTMLDivElement | null; flip: HTMLDivElement | null }>()).current;
  const sparkEls = useRef<(HTMLDivElement | null)[]>([]);
  /** Name tags, in a layer of their own over every body; their size is read after each render */
  const tagEls = useRef(new Map<string, HTMLSpanElement | null>()).current;
  const tagSize = useRef(new Map<string, { w: number; h: number }>()).current;
  const sizeRef = useLatest(size);
  const flickerRef = useRef<SVGSVGElement>(null);
  /** 「안전 구역」 signs; their boxes and the call lines' (centre, size) are kept clear by escaped bodies and name tags */
  const signEls = useRef<(HTMLDivElement | null)[]>([]);
  const clearBoxes = useRef<{ x: number; y: number; w: number; h: number }[]>([]);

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
    let lastDraw = 0;
    /** Escaped bodies: where they hopped from and the spot on the safe ground they stand on (field units: ring 1 = 1) */
    const landed = new Map<string, { ux0: number; uy0: number; s0: number; ux: number; uy: number; at: number }>();
    /** How far each name tag was last pushed off its place under the body (eased, so tags glide apart) */
    const tagOff = new Map<string, { x: number; y: number }>();

    /** A free spot just outside the drawn ring, nearest the way the body left, clear of the others and the call lines */
    const land = (id: string, x: number, y: number) => {
      const b = game.bodies.find((o) => o.participant.id === id);
      if (!b) return;
      const { sx, sy, cx, cy } = viewRef.current;
      const { w, h } = sizeRef.current;
      const z = zoomOf(game.ring);
      const D = 2 * b.r * sx * ESC_SCALE;
      const tall = D * 1.2;
      const spots = [...landed.values()].map((o) => ({ x: cx + o.ux * sx, y: cy + o.uy * sy }));
      const a0 = Math.atan2(y, x);
      const rim = game.ring * z * 1.04;
      const rho = rim + b.r * ESC_SCALE * 1.4;
      /** The spot at angle `a`, pulled onto the field; null if that puts it on the ring or on someone */
      const spotAt = (a: number, apart: number) => {
        const px = Math.min(w - D / 2 - 2, Math.max(D / 2 + 2, cx + Math.cos(a) * rho * sx));
        const py = Math.min(h * (1 - ESC_BOTTOM) - D * 0.6, Math.max(h * ESC_TOP + tall, cy + Math.sin(a) * rho * sy));
        const ux = (px - cx) / sx;
        const uy = (py - cy) / sy;
        // feet off the ring (the disc may overlap the rim)
        if (Math.hypot(ux, uy) < rim + b.r * ESC_SCALE * 0.6) return null;
        if (spots.some((s) => Math.abs(s.x - px) < D * apart && Math.abs(s.y - py) < tall * 0.7)) return null;
        // the body runs from its head (py - tall) to its name tag (about py + D)
        if (
          clearBoxes.current.some(
            (s) => Math.abs(s.x - px) < s.w / 2 + D / 2 && py + D > s.y - s.h / 2 && py - tall < s.y + s.h / 2,
          )
        )
          return null;
        return { ux, uy };
      };
      let pick: { ux: number; uy: number } | null = null;
      // near the way it left first, side by side; then shoulder to shoulder; then anywhere round the ring
      for (const [apart, reach] of [
        [0.92, 1.2],
        [0.6, 1.2],
        [0.6, Math.PI],
      ]) {
        for (let k = 0; !pick && Math.ceil(k / 2) * 0.07 <= reach; k++)
          pick = spotAt(a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.07, apart);
        if (pick) break;
      }
      if (!pick) {
        // no room left: where it left, even if it crowds another
        const px = Math.min(w - D / 2 - 2, Math.max(D / 2 + 2, cx + Math.cos(a0) * rho * sx));
        const py = Math.min(h * (1 - ESC_BOTTOM) - D * 0.6, Math.max(h * ESC_TOP + tall, cy + Math.sin(a0) * rho * sy));
        pick = { ux: (px - cx) / sx, uy: (py - cy) / sy };
      }
      landed.set(id, { ux0: x * z, uy0: y * z, s0: z, ...pick, at: game.elapsed + afterDone });
    };

    const knockFx = (big: boolean) => {
      const shake = shakeRef.current;
      if (shake && !reduce) {
        shake.classList.remove('animate-shake');
        void shake.offsetWidth;
        shake.classList.add('animate-shake');
      }
      // a faint blink only: the field stays readable at the moment that matters
      flashRef.current?.animate([{ opacity: reduce ? 0.2 : big ? 0.35 : 0.25 }, { opacity: 0 }], {
        duration: big ? 500 : 300,
        easing: 'ease-out',
      });
    };

    const spark = (x: number, y: number, strength: number) => {
      const el = sparkEls.current[sparkNext];
      sparkNext = (sparkNext + 1) % SPARKS;
      if (!el) return;
      const { cx, cy } = viewRef.current;
      const z = zoomOf(game.ring);
      const sx = viewRef.current.sx * z;
      const sy = viewRef.current.sy * z;
      const big = strength > 1.3;
      el.textContent = big ? '쿵!' : '퍽';
      el.className = `absolute left-0 top-0 z-20 pointer-events-none font-black leading-none ${
        big ? 'text-rose-400 text-2xl sm:text-4xl' : 'text-amber-300 text-lg sm:text-2xl'
      }`;
      const px = cx + x * sx;
      const py = cy + y * sy - sx * 0.12;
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
          // the finalists from the start: no standoff, just a short title card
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
        if (e.kind === 'safe') {
          land(e.id, e.x, e.y);
          later(() => sound.playFinishLine(false), 180);
        }
        setSnap((s) => ({
          ...s,
          alive: game.alive.length,
          out: { ...s.out, [e.id]: { rank: e.rank, outNo: e.outNo, kind: e.kind } },
          lastOut: {
            id: e.id,
            rank: e.rank,
            outNo: e.outNo,
            kind: e.kind,
            x: e.x,
            y: e.y,
            reach: game.ring * zoomOf(game.ring),
          },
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
          survivors: e.survivors,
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
      if (!game.final || done || game.alive.length <= game.count) return;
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
      const { cx, cy } = viewRef.current;
      const z = zoomOf(game.ring);
      const sx = viewRef.current.sx * z;
      const sy = viewRef.current.sy * z;
      const ring = ringRef.current;
      if (ring) {
        ring.style.transform = `translate3d(${cx}px, ${cy}px, 0) scale(${game.ring * z})`;
        if (startRef.current) startRef.current.style.opacity = String(Math.max(0, 1 - (z - 1) * 5));
        const hot = game.shrinking || (game.final && !done);
        ring.style.setProperty(
          '--hot',
          hot ? String(reduce ? 0.7 : 0.55 + 0.45 * Math.sin(ts / (game.final ? 90 : 160))) : '0',
        );
      }
      const light = lightRef.current;
      if (light && game.final)
        light.style.opacity = String(reduce ? 0.8 : 0.65 + 0.35 * Math.exp(-(ts - lastBeat) / 160));
      if (slowRef.current) slowRef.current.style.opacity = timeScale < 0.6 ? '1' : '0';
      // the penalty ring's inner flames flicker on the loop clock, so they stand still while the game is paused
      const flicker = flickerRef.current;
      if (flicker) {
        const k = FLICKER.length - 1;
        const p = ((ts % FLICKER_MS) / FLICKER_MS) * k;
        const i = Math.floor(p);
        const v = FLICKER[i] + (FLICKER[Math.min(k, i + 1)] - FLICKER[i]) * (p - i);
        flicker.style.opacity = reduce ? '0.8' : v.toFixed(2);
      }
      const now = game.elapsed + afterDone;
      const base = viewRef.current;
      /** Where each name tag wants to sit: under its body's disc */
      const tags: { id: string; x: number; y: number; w: number; h: number; x0: number; y0: number }[] = [];
      for (const b of game.bodies) {
        const id = b.participant.id;
        const els = bodyEls.get(id);
        if (!els?.wrap) continue;
        let px = cx + b.x * sx;
        let py = cy + b.y * sy;
        let scale = z;
        let depth = b.y;
        let extra = '';
        let opacity = 1;
        const spot = landed.get(id);
        if (spot) {
          // 탈출: a happy hop onto the safe ground, then a little cheer on the spot
          const t = reduce ? 1 : Math.min(1, (now - spot.at) / ESC_HOP);
          const e = 1 - (1 - t) ** 2;
          const ux = spot.ux0 + (spot.ux - spot.ux0) * e;
          const uy = spot.uy0 + (spot.uy - spot.uy0) * e;
          scale = spot.s0 + (ESC_SCALE - spot.s0) * e;
          const tall = 2.4 * b.r * base.sx * scale;
          px = cx + ux * base.sx;
          py = cy + uy * base.sy;
          depth = uy / Math.max(0.1, z);
          if (!reduce) {
            const cheer = t < 1 ? 0 : Math.abs(Math.sin(ts / 190 + b.seat * 1.7)) * (now - spot.at < 3 ? 0.14 : 0.05);
            // the hop never takes the head into the top call line (or past the field's top, under the header)
            const room = Math.max(0, py - tall - sizeRef.current.h * ESC_TOP);
            const lift = Math.min((Math.sin(Math.PI * t) * 0.9 + cheer) * tall, room);
            extra = ` translateY(${-lift / scale}px)`;
          }
        } else if (!b.alive && b.outNo !== undefined && b.outAt !== undefined) {
          // 탈락: off the edge, a hop, then down and out of sight
          const t = Math.min(1, (now - b.outAt) / FADE);
          opacity = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
          if (!reduce) {
            py += sy * (1.3 * t * t - 0.5 * t);
            extra = ` rotate(${(b.x < 0 ? -1 : 1) * t * 400}deg) scale(${1 - t * 0.3})`;
          }
        } else if (b.dash > 0 && !reduce) {
          extra = ` scale(${1 + b.dash * 0.25})`;
        }
        moveLayer(els.wrap, `translate3d(${px}px, ${py}px, 0) scale(${scale})${extra}`, scale);
        els.wrap.style.opacity = String(opacity);
        // depth by row, kept in 10..19 so sparks (z-20), name tags (z-[21]) and stamps (z-30) stay on top
        els.wrap.style.zIndex = String(Math.max(10, Math.min(19, 14 + Math.round(depth * 5))));
        if (els.flip && Math.abs(b.vx) > 0.05) els.flip.style.transform = b.vx < 0 ? 'scaleX(-1)' : '';

        const tag = tagEls.get(id);
        if (!tag) continue;
        tag.style.opacity = String(opacity);
        const sz = tagSize.get(id);
        if (!sz || opacity < 0.05) continue;
        const discH = 2 * b.r * base.sy * scale;
        const ty = py + discH * 0.36 + sz.h / 2;
        tags.push({ id, x: px, y: ty, w: sz.w, h: sz.h, x0: px, y0: ty });
      }

      // name tags never cover each other or the 안전 구역 signs: push overlapping pairs apart along the shorter way
      // (a sign stays put, the tag takes the whole push), then keep them on the field
      const { w: fw, h: fh } = sizeRef.current;
      const boxes = [
        ...tags.map((t) => ({ ...t, fixed: false })),
        ...clearBoxes.current.map((s) => ({ ...s, fixed: true })),
      ];
      for (let it = 0; it < 8; it++) {
        let moved = false;
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const p = boxes[i];
            const q = boxes[j];
            if (p.fixed && q.fixed) continue;
            const ox = (p.w + q.w) / 2 + TAG_GAP - Math.abs(p.x - q.x);
            const oy = (p.h + q.h) / 2 + TAG_GAP - Math.abs(p.y - q.y);
            if (ox <= 0 || oy <= 0) continue;
            moved = true;
            const sp = p.fixed ? 0 : q.fixed ? 1 : 0.5;
            const sq = 1 - sp;
            if (ox < oy * 0.6) {
              const s = p.x <= q.x ? 1 : -1;
              p.x -= s * ox * sp;
              q.x += s * ox * sq;
            } else {
              const s = p.y <= q.y ? 1 : -1;
              p.y -= s * oy * sp;
              q.y += s * oy * sq;
            }
          }
        }
        if (!moved) break;
      }
      boxes.forEach((b, i) => {
        if (i < tags.length) {
          tags[i].x = b.x;
          tags[i].y = b.y;
        }
      });
      const ease = lastDraw && ts > lastDraw ? 1 - Math.exp(-(ts - lastDraw) / 70) : 1;
      lastDraw = ts;
      for (const t of tags) {
        // the push-apart eases in and out; the tag itself keeps up with its body
        const prev = tagOff.get(t.id);
        const ox = t.x - t.x0;
        const oy = t.y - t.y0;
        const off = prev ? { x: prev.x + (ox - prev.x) * ease, y: prev.y + (oy - prev.y) * ease } : { x: ox, y: oy };
        tagOff.set(t.id, off);
        const x = Math.min(fw - t.w / 2 - 2, Math.max(t.w / 2 + 2, t.x0 + off.x));
        const y = Math.min(fh - t.h / 2 - 2, Math.max(t.h / 2 + 2, t.y0 + off.y));
        tagEls.get(t.id)!.style.transform =
          `translate3d(${(x - t.w / 2).toFixed(1)}px, ${(y - t.h / 2).toFixed(1)}px, 0)`;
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
    // game/targetRank/targetCount are fixed for the lifetime of this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // name tags change with the state (colour, wording): read their size before the frame places them
  useLayoutEffect(() => {
    for (const [id, el] of tagEls) if (el) tagSize.set(id, { w: el.offsetWidth, h: el.offsetHeight });
    // the signs are centred on their spot (translate -50%); the call lines sit in a slot across the field
    const signs = signEls.current
      .filter((el): el is HTMLDivElement => !!el)
      .map((el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }));
    const calls = [...(boardRef.current?.querySelectorAll<HTMLElement>('.stage-call') ?? [])].map((el) => {
      const slot = el.offsetParent as HTMLElement | null;
      return {
        x: (slot?.offsetLeft ?? 0) + el.offsetLeft + el.offsetWidth / 2,
        y: (slot?.offsetTop ?? 0) + el.offsetTop + el.offsetHeight / 2,
        w: el.offsetWidth,
        h: el.offsetHeight,
      };
    });
    clearBoxes.current = [...signs, ...calls];
  }, [snap, overlay, size.w, size.h, tagEls, tagSize]);
  // bodies and ring get their position before the first paint, and again whenever the board resizes
  useLayoutEffect(() => drawRef.current(gameNow()), [size.w, size.h]);
  // the loop also draws before GO, so a resize before the start is followed too
  useGameLoop((dt, ts) => frameRef.current(dt, ts), true);

  const ended = snap.survivors.length > 0;
  useEffect(() => {
    if (ended) setElapsed(gameRef.current!.elapsed);
  }, [ended]);

  // ---- derived UI ----
  const game = gameRef.current;
  const outCount = Object.values(snap.out).filter((o) => o.outNo).length;
  const live = started && !ended && n > 1;
  const inFinal = live && snap.finalists.length > 0;
  const survivors = new Set(snap.survivors);
  const survivorNames = snap.survivors.map(nameOf).join('·');
  const classic = target === 1;
  /** The bet holds the last ranks (꼴등, 꼴등 k명): every ring-out is safe */
  const lastBand = target + betCount - 1 >= n;
  /**
   * Staying in the ring is what pays (the next ring-out is a 탈출, or it is over and the ones left pay): the ring is
   * drawn as the penalty zone, red hot with flames at the rim, and the ground round it as the safe zone
   */
  const penalty = n > 1 && !classic && (snap.nextKind === 'safe' || ended);
  /** What staying in the ring to the end means */
  const stayWin = multi
    ? lastBand
      ? `남는 ${betCount}명 당첨`
      : `남는 ${betCount}명이 ${tLabel} 당첨`
    : `남으면 ${tLabel} 당첨`;

  /** What the next ring-out means, e.g. "먼저 나가는 쪽 탈출 · 남으면 꼴등 당첨" */
  const nextOutText =
    snap.nextKind === 'safe' ? `먼저 나가는 ${multi ? '1명' : '쪽'} 탈출` : `밀려나면 ${snap.nextRank ?? ''}등 탈락`;
  const finalText = `${nextOutText} · ${stayWin}`;

  // the field shows the rule (penalty ring, safe ground, the bottom call line); only a bet whose meaning flips
  // halfway, and the lone player, still need a word
  const rule =
    n <= 1
      ? { title: '단독 출전', text: '혼자라서 바로 1등 확정' }
      : !classic && !lastBand
        ? { title: '벌칙 링', text: `먼저 밀려난 ${n - target - betCount + 1}명은 탈락, 그다음부터 링 밖은 안전` }
        : null;

  let danger: React.ReactNode = null;
  if (ended) {
    danger = <DangerPill locked label="당첨 확정:" name={survivorNames} />;
  } else if (inFinal && multi && snap.riskId) {
    // one of the finalists leaves: the one nearest the edge is closest to it
    danger = (
      <DangerPill
        locked={false}
        pulse
        label={`${betCount + 1}명 중 1명 ${snap.nextKind === 'safe' ? '탈출' : '탈락'} · 가장 바깥:`}
        name={nameOf(snap.riskId)}
      />
    );
  } else if (inFinal && !multi && snap.safeId) {
    danger = <DangerPill locked={false} pulse label={`${tLabel} 당첨 유력:`} name={nameOf(snap.safeId)} />;
  } else if (started && n > 1) {
    danger = (
      <div className="stage-chip">
        {tLabel} 당첨까지 링아웃 {n - betCount - outCount}회
      </div>
    );
  }

  /** Ringed in rose: the ones who pay, or in a one-winner final the one likeliest to */
  const isHotId = (id: string) => survivors.has(id) || (inFinal && !multi && snap.safeId === id);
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
        // at the ring edge where the body left, kept on the field and clear of the call lines
        const d = Math.hypot(snap.lastOut.x, snap.lastOut.y) || 1;
        const x = view.cx + (snap.lastOut.x / d) * view.sx * snap.lastOut.reach;
        const y = view.cy + (snap.lastOut.y / d) * view.sy * snap.lastOut.reach;
        return {
          x: Math.min(size.w * 0.84, Math.max(size.w * 0.16, x)),
          y: Math.min(size.h * 0.8, Math.max(size.h * 0.24, y)),
        };
      })()
    : null;

  const survivorText = snap.timeout
    ? multi
      ? `시간 종료 · 중앙에 가까운 ${betCount}명 ${tLabel} 당첨`
      : `시간 종료 · 중앙에 가장 가까워 ${tLabel} 당첨`
    : classic
      ? `최후의 ${betCount}인 · ${tLabel} 당첨`
      : `끝까지 링에 남아 ${tLabel} 당첨`;

  const boardRows: StageRow[] = rows.map((b) => {
    const id = b.participant.id;
    const out = snap.out[id];
    const nearEdge = live && (!inFinal || multi) && snap.riskId === id && snap.alive > 1;
    let tone: StageTone = isHotId(id) ? 'pay' : 'idle';
    let status = '링 안';
    if (survivors.has(id)) status = '당첨';
    else if (out) {
      tone = out.kind === 'safe' ? 'safe' : 'out';
      status = !out.outNo ? '판정' : out.kind === 'safe' ? '탈출' : '탈락';
    } else if (inFinal && !multi && snap.safeId === id) status = '당첨 유력';
    else if (nearEdge) {
      status = snap.nextKind === 'safe' ? '탈출 직전' : '위험';
      tone = 'turn';
    } else if (inFinal) status = '결승';
    return { participant: b.participant, rank: out && `${out.rank}등`, status, tone };
  });

  /** Finalists' names with crossed swords between them */
  const versus = snap.finalists.map((id, i) => (
    <React.Fragment key={id}>
      {i > 0 && <Swords className="w-[1em] h-[1em] shrink-0 text-amber-300" aria-label="대" />}
      <span>{nameOf(id)}</span>
    </React.Fragment>
  ));

  const last = snap.lastOut;

  return (
    <GameShell
      game={meta}
      mood={ended ? 'win' : inFinal ? 'final' : live && snap.sudden ? 'tense' : 'calm'}
      count={count}
      goText={n > 1 ? `끝까지 ${stayWin}!` : '씨름 시작!'}
      elapsed={elapsed}
      remaining={{ left: snap.alive, total: n, label: '링 안' }}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        live && snap.sudden ? (
          <span className="stage-chip" data-tone="pay">
            서든데스
          </span>
        ) : inFinal ? (
          <span className="stage-chip" data-tone="final">
            결승
          </span>
        ) : live && snap.shrinking ? (
          <span className="stage-chip" data-tone="pay">
            링 축소 중
          </span>
        ) : null
      }
      danger={danger}
    >
      <StageLayout
        phoneHeight="min(100vw, 60dvh)"
        board={
          <StageBoard
            rows={boardRows}
            note={
              rule && (
                <>
                  <b>{rule.title}</b> · {rule.text}
                </>
              )
            }
          />
        }
      >
        <div ref={shakeRef} className="absolute inset-0">
          <div ref={boardRef} className="absolute inset-0">
            {/* lamps over the final; they flare with the heartbeat */}
            {inFinal && (
              <div
                ref={lightRef}
                className="absolute left-1/2 pointer-events-none will-change-[opacity]"
                style={{
                  top: '-18%',
                  width: view.sx * 2.1,
                  height: view.cy + view.sy + size.h * 0.18,
                  marginLeft: -view.sx * 1.05,
                  background: 'linear-gradient(rgba(255, 226, 150, 0.6), rgba(255, 226, 150, 0.1))',
                  clipPath: 'polygon(38% 0, 62% 0, 100% 88%, 82% 100%, 18% 100%, 0 88%)',
                }}
                aria-hidden
              />
            )}
            {/* the safe ground round a penalty ring: green, and wider as the ring closes in */}
            {penalty && (
              <>
                <div
                  className="absolute rounded-full pointer-events-none"
                  style={{
                    left: view.cx - view.sx * 1.2,
                    top: view.cy - view.sy * 1.2,
                    width: view.sx * 2.4,
                    height: view.sy * 2.4,
                    background:
                      'radial-gradient(closest-side, rgba(52, 211, 153, 0.42), rgba(16, 185, 129, 0.3) 78%, rgba(16, 185, 129, 0) 100%)',
                  }}
                  aria-hidden
                />
                <div
                  className="absolute rounded-full border-[3px] border-dashed border-emerald-300/70 pointer-events-none"
                  style={{
                    left: view.cx - view.sx * 1.1,
                    top: view.cy - view.sy * 1.1,
                    width: view.sx * 2.2,
                    height: view.sy * 2.2,
                  }}
                  aria-hidden
                />
                {[-1, 1].map((side, i) => (
                  <div
                    key={side}
                    ref={(el) => {
                      signEls.current[i] = el;
                    }}
                    className="absolute z-[9] -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-sm sm:text-base font-black whitespace-nowrap pointer-events-none"
                    style={{
                      left: Math.min(size.w - 56, Math.max(56, view.cx + side * view.sx * 0.98)),
                      top: Math.min(size.h * (1 - ESC_BOTTOM) - 12, view.cy + view.sy * 0.86),
                    }}
                  >
                    <ShieldCheck className="w-[1.1em] h-[1.1em]" aria-hidden />
                    안전 구역
                  </div>
                ))}
              </>
            )}
            {/* where the ring stood at the start */}
            <div
              ref={startRef}
              className="absolute rounded-full border-2 border-dashed border-white/25"
              style={{
                left: view.cx - view.sx,
                top: view.cy - view.sy,
                width: view.sx * 2,
                height: view.sy * 2,
              }}
            />
            {/* the live ring: a clay mound with a straw rope, drawn at full size and scaled per frame */}
            <div ref={ringRef} className="absolute left-0 top-0 w-0 h-0 will-change-transform" aria-hidden>
              <svg
                viewBox="-110 -110 220 250"
                preserveAspectRatio="none"
                className="absolute overflow-visible"
                style={{
                  left: -view.sx * 1.1,
                  top: -view.sy * 1.1,
                  width: view.sx * 2.2,
                  height: view.sy * 2.5,
                }}
              >
                <defs>
                  <radialGradient id="sumo-clay" cx="0.5" cy="0.42" r="0.62">
                    <stop offset="0" stopColor="#FFE9BF" />
                    <stop offset="0.65" stopColor="#F0C07E" />
                    <stop offset="1" stopColor="#CE8C4B" />
                  </radialGradient>
                  <radialGradient id="sumo-hot" cx="0.5" cy="0.45" r="0.6">
                    <stop offset="0" stopColor="#9F1239" />
                    <stop offset="0.7" stopColor="#BE123C" />
                    <stop offset="1" stopColor="#EA580C" />
                  </radialGradient>
                </defs>
                <path d="M-104 0 V14 A104 104 0 0 0 104 14 V0 Z" fill={penalty ? '#4C0519' : '#6E3B1E'} />
                <path d="M-104 0 V6 A104 104 0 0 0 104 6 V0 Z" fill={penalty ? '#881337' : '#8F5229'} />
                <circle r="104" fill={penalty ? '#7F1D1D' : '#B8743D'} />
                {penalty ? (
                  <>
                    {/* the penalty zone: red hot, a warning stripe round it, 벌칙 painted on the floor */}
                    <circle r="99" fill="url(#sumo-hot)" />
                    <circle r="93" fill="none" stroke="#450A0A" strokeWidth="10" />
                    <circle r="93" fill="none" stroke="#FECDD3" strokeWidth="10" strokeDasharray="7 7" />
                    <text
                      y="13"
                      textAnchor="middle"
                      fontSize="34"
                      fontWeight="900"
                      letterSpacing="6"
                      fill="#FFE4E6"
                      opacity="0.3"
                    >
                      벌칙 구역
                    </text>
                  </>
                ) : (
                  <>
                    <circle r="99" fill="url(#sumo-clay)" />
                    <circle r="99" fill="none" stroke="#FFF3D6" strokeWidth="6" />
                    <circle r="99" fill="none" stroke="#C99A55" strokeWidth="6" strokeDasharray="3 7" />
                    <rect x="-30" y="-9" width="3" height="18" rx="1.5" fill="#A8672F" opacity="0.7" />
                    <rect x="27" y="-9" width="3" height="18" rx="1.5" fill="#A8672F" opacity="0.7" />
                  </>
                )}
                <circle r="99" fill="none" stroke="#F43F5E" strokeWidth="7" style={{ opacity: 'var(--hot, 0)' }} />
                {penalty && <path d={flames(view.sx / view.sy, 36, 13, 0)} fill="#F97316" opacity="0.9" />}
              </svg>
              {penalty && (
                // flickering inner flames: a layer of its own so the flicker is an opacity change only
                <svg
                  ref={flickerRef}
                  viewBox="-110 -110 220 250"
                  preserveAspectRatio="none"
                  className="absolute overflow-visible will-change-[opacity]"
                  style={{
                    left: -view.sx * 1.1,
                    top: -view.sy * 1.1,
                    width: view.sx * 2.2,
                    height: view.sy * 2.5,
                  }}
                >
                  <path d={flames(view.sx / view.sy, 36, 8, 0.5)} fill="#FDE047" />
                </svg>
              )}
            </div>

            {/* bodies (position/opacity driven per frame): a disc in the member's color, the snack standing on it */}
            {game.bodies.map((b) => {
              const { participant } = b;
              const id = participant.id;
              const D = 2 * b.r * view.sx;
              const discH = D * (view.sy / view.sx);
              const tall = D * 1.2;
              const out = snap.out[id];
              const isSurvivor = survivors.has(id);
              const isOut = !!out && !isSurvivor;
              const isSafe = isOut && out.kind === 'safe';
              const isHot = isHotId(id);
              const ring = isHot ? '#FB7185' : inFinal && snap.finalists.includes(id) ? '#FFFFFF' : '';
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
                    className="absolute rounded-full"
                    style={{
                      left: -D / 2,
                      top: -discH / 2,
                      width: D,
                      height: discH,
                      background: colorOf(participant).solid,
                      border: `${Math.max(2, D * 0.05)}px solid ${ring || 'rgba(255,255,255,0.55)'}`,
                    }}
                  />
                  <div
                    className={`absolute ${isOut && !isSafe ? 'grayscale' : ''}`}
                    style={{ left: -tall / 2, top: discH * 0.2 - tall, width: tall, height: tall }}
                  >
                    <div
                      ref={(el) => {
                        const cur = bodyEls.get(id) ?? { wrap: null, flip: null };
                        cur.flip = el;
                        bodyEls.set(id, cur);
                      }}
                      className="w-full h-full"
                    >
                      <div
                        className="origin-top-left"
                        // the stage rebases --spacing (stage.css); `lg` is 80 px only at the plain one
                        style={
                          {
                            '--spacing': '4px',
                            width: 80,
                            height: 80,
                            transform: `scale(${tall / 80})`,
                          } as React.CSSProperties
                        }
                      >
                        <MemberCharacter
                          participant={participant}
                          size="lg"
                          isWinner={isSurvivor && classic}
                          mood={
                            isSurvivor
                              ? 'sweat'
                              : isOut
                                ? isSafe
                                  ? 'happy'
                                  : 'dizzy'
                                : isHot
                                  ? 'shock'
                                  : penalty
                                    ? 'sweat'
                                    : 'normal'
                          }
                          showDust={false}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* name tags over every body, placed per frame so they never cover each other */}
            <div className="absolute inset-0 z-[21] pointer-events-none">
              {game.bodies.map(({ participant }) => {
                const id = participant.id;
                const out = snap.out[id];
                const tone = isHotId(id)
                  ? 'bg-rose-600 text-white'
                  : out && !survivors.has(id) && out.kind === 'safe'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-950/85 text-white';
                return (
                  <span
                    key={id}
                    ref={(el) => {
                      tagEls.set(id, el);
                    }}
                    className={`absolute left-0 top-0 flex items-center gap-1 whitespace-nowrap pl-1 pr-1.5 rounded-md text-xs sm:text-sm font-black leading-tight ${tone}`}
                  >
                    <span
                      className="w-[0.6em] h-[0.6em] rounded-full shrink-0 border border-white/70"
                      style={{ background: colorOf(participant).solid }}
                      aria-hidden
                    />
                    {participant.name}
                  </span>
                );
              })}
            </div>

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

            {last && stampPt && (
              <KoStamp
                key={`ko-${last.outNo}`}
                x={stampPt.x}
                y={stampPt.y}
                rank={last.rank}
                kind={last.kind}
                big={ended}
              />
            )}

            {/* slow motion tag (opacity driven per frame) */}
            <div
              ref={slowRef}
              className="stage-chip absolute right-2 top-2 z-40 pointer-events-none transition-opacity duration-200"
              style={{ opacity: 0 }}
              aria-hidden
            >
              슬로 모션
            </div>

            {/* top line: the survivor, the finalists, or who left last */}
            {ended ? (
              <StageCall id="win" tone="pay">
                {classic ? <Crown aria-hidden /> : <Target aria-hidden />}
                {survivorNames} {tLabel} 당첨
              </StageCall>
            ) : inFinal && (overlay === 'final' || !snap.standoff) ? (
              // the final's intro stays in the call line, clear of the finalists (no card over the field)
              <StageCall id={overlay === 'final' ? 'final-intro' : 'final'} tone="final">
                {overlay === 'final' && (
                  <span className="text-[1.15em] text-amber-300">
                    {n === 2 ? '1대1 맞대결!' : `최후의 ${snap.finalists.length}인!`}
                  </span>
                )}
                {versus}
              </StageCall>
            ) : last && !inFinal ? (
              <StageCall id={`o${last.outNo}`} tone={last.kind === 'safe' ? 'safe' : 'out'}>
                {last.kind === 'safe' ? <ShieldCheck aria-hidden /> : <Skull aria-hidden />}
                {nameOf(last.id)} {last.kind === 'safe' ? '탈출' : '탈락'} {last.rank}등
              </StageCall>
            ) : null}

            {/* bottom line: what leaving the ring means right now */}
            {live && snap.nextKind && overlay !== 'reveal' && (
              <StageCall id={inFinal ? 'final' : `${snap.nextKind}-${snap.nextRank}`} at="bottom">
                {snap.nextKind === 'safe' ? <ShieldCheck aria-hidden /> : <Skull aria-hidden />}
                {inFinal ? finalText : `지금 나가면 ${snap.nextKind === 'safe' ? '탈출' : '탈락'} · ${snap.nextRank}등`}
              </StageCall>
            )}

            {/* the reveal: why they pay, in the bottom call line (the top one names them), clear of the ring */}
            {overlay === 'reveal' && ended && (
              <StageCall id="reveal" tone="pay" at="bottom">
                {classic ? <Crown aria-hidden /> : <Target aria-hidden />}
                {survivorText}
              </StageCall>
            )}

            <div ref={flashRef} className="absolute -inset-[45%] bg-rose-100 opacity-0 pointer-events-none z-30" />
          </div>
        </div>
      </StageLayout>
    </GameShell>
  );
};
