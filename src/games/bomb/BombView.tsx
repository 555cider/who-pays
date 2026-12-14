import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Bomb, Crown } from 'lucide-react';
import { GameViewProps } from '../../types';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useElementSize, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { StageBoard, StageCall, StageCard, StageLayout, type StageRow, type StageTone } from '../stage/Stage';
import { HORIZON } from '../stage/StageBackdrop';
import { BRINK, BombEvent, BombGame } from './engine';
import { MIDDLE_ROWS, backSpot, middleOf, nearestTurn, rimAt, sceneOf, seatSpots, type Spot } from './layout';
import { Blast, BombArt, FuseRope, Platform, Soot, ropeOf, type RopeEls } from './props';
import { meta } from './meta';
import { moveLayer } from '../stage/layer';
import { bombSfx } from './sfx';
import { colorOf } from '../../data/roster';
import { groupWord } from '../../data/betItems';
import { sound } from '../../utils/sound';
import { setBgmFinal, startBgm, stopBgm } from '../../utils/bgm';
import { prefersReducedMotion } from '../../utils/motion';
import { gameNow } from '../../utils/pause';

/** Delay from the last blast to the result screen (ms) */
const RESULT_DELAY = 3200;
/** The card naming the payer waits for the blast to clear (ms) */
const REVEAL_DELAY = 750;
/** Sparks trailing a flying bomb */
const TRAIL = 7;
/** Steps the bomb's face, fuse and color are redrawn in */
const HEAT_STEPS = 12;
/** Heat from which the stage turns tense: the fuse can run out any moment after a little more */
const TENSE = 0.75;
/** Bomb box in the hands, as a share of the holder's sprite */
const IN_HAND = 0.8;
/** Largest bomb in the hands, against its size on the mat */
const MOST_IN_HAND = 1.15;
/** Shell radius as a share of the bomb box (BombArt: r 37 of 100) */
const SHELL = 0.37;
/** Seconds a throw's path stays on the stage after the catch */
const ARC_FADE = 1.1;
/** How far the holder's sprite swells: holding, and at the end of the brink */
const HOLD_GROW = 1.06;
const BRINK_GROW = 0.2;
/** How much the bomb swells as the fuse burns down, and more in the brink (see `growNow`) */
const HOT_GROW = 0.15;
const BRINK_SWELL = 0.55;

interface Snapshot {
  round: number;
  holder: string;
  alive: number;
  /** Blown up so far: id → rank */
  blown: Record<string, number>;
  /** Blown up before the last round, in order: they leave the platform */
  left: string[];
  /** Latest throw of this round; count = throws so far */
  pass?: { from: string; to: string; count: number };
  /** Latest blast, for the words on the mat between rounds */
  last?: { id: string; rank: number };
  /** The fuse ran out on this player */
  brinkHolder: string;
  /** Everyone blown up (set at the end) */
  targetIds: string[];
  /** Every rank, at the end */
  ranks: Record<string, number>;
  boom?: { at: { id: string; x: number; y: number }[]; size: number; key: number };
}

/** Where a player is drawn: on the way from `from` to `to` since `t0` */
interface Actor extends Spot {
  from: Spot;
  to: Spot;
  t0: number;
  dur: number;
  /** Height of the jump (px) */
  hop: number;
  /** Turns in the air (degrees) */
  spin: number;
  away: boolean;
}

interface ActorEls {
  wrap: HTMLDivElement | null;
  body: HTMLDivElement | null;
  tag: HTMLSpanElement | null;
  /** Half the name tag's width, measured when it changes */
  half: number;
}

export const BombView: React.FC<GameViewProps> = ({ participants, targetRank, targetCount, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);
  const { nameOf } = usePlayers(participants);

  const n = participants.length;
  const gameRef = useRef<BombGame | null>(null);
  if (!gameRef.current) gameRef.current = new BombGame(participants, targetRank, undefined, targetCount);
  const game = gameRef.current;
  /** 당첨 인원 = rounds, a bomb each */
  const band = game.targetCount;
  const targetLabel = groupWord(n - band + 1, band, n);

  const [snap, setSnap] = useState<Snapshot>({
    round: 0,
    holder: '',
    alive: n,
    blown: {},
    left: [],
    brinkHolder: '',
    targetIds: [],
    ranks: {},
  });
  const [, setTick] = useState(0);
  const [live, setLive] = useState('');
  const [revealed, setRevealed] = useState(false);

  const fieldRef = useRef<HTMLDivElement>(null);
  const shakeRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const lampRef = useRef<HTMLDivElement>(null);
  const heatRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const bombRef = useRef<HTMLDivElement>(null);
  const flipRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const flameRef = useRef<HTMLDivElement>(null);
  const trailEls = useRef<(HTMLDivElement | null)[]>([]);
  const arcRef = useRef<SVGGElement>(null);
  const passRef = useRef<HTMLDivElement>(null);
  const ropeEls = useRef<RopeEls>({ cover: null, inner: null, spark: null, flame: null }).current;
  const actorEls = useRef(new Map<string, ActorEls>()).current;
  const actors = useRef(new Map<string, Actor>()).current;

  const [reducedMotion] = useState(prefersReducedMotion);
  const size = useElementSize(fieldRef, { w: 360, h: 400 });
  /** Where the backdrop's ground starts, in field pixels */
  const [horizon, setHorizon] = useState(120);
  useLayoutEffect(() => {
    const field = fieldRef.current;
    const stage = field?.closest('.game-stage');
    if (!field || !stage) return;
    const box = stage.getBoundingClientRect();
    setHorizon(box.top + box.height * HORIZON - field.getBoundingClientRect().top);
  }, [size.w, size.h]);
  const scene = useMemo(() => sceneOf(size.w, size.h, horizon), [size.w, size.h, horizon]);
  const sceneRef = useLatest(scene);
  /** Sprites are laid out near their largest size and scaled down, so they stay sharp */
  const baseS = Math.round(size.h * 0.4);
  const baseRef = useLatest(baseS);
  /** The bomb's box resting on the mat; in the hands it is scaled to the holder */
  const bombW = Math.round(scene.ry * 0.72);
  const bombWRef = useLatest(bombW);

  /** Frame-loop state that lives across renders */
  const loop = useRef({
    lastUi: 0,
    done: false,
    /** Bomb already went off this round (hidden until the next round) */
    bombGone: false,
    beatAcc: 0,
    boomKey: 0,
    stopDrum: null as (() => void) | null,
    lastBeat: -1e9,
    /** The music's last part is cued once, when the last bomb turns hot */
    finalCue: false,
    /** Bomb's drawn place and scale, eased between the mat and the hands */
    bomb: { x: 0, y: 0, k: 1, set: false },
    trail: [] as { x: number; y: number }[],
    trailAt: 0,
    /** The side each holder keeps the bomb on (1 = right): the side it came from, so a catch never crosses the face */
    sides: new Map<string, number>(),
    /** A throw's path is on the stage */
    arcOn: false,
  }).current;

  // The music starts once the GO overlay is gone, unless the round is already over (one player: it ends at GO)
  useEffect(() => {
    if (count === -1 && !loop.done) startBgm('bomb');
  }, [count, loop]);

  // Leaving the screen (경기 중단 too) cuts the music, the drumroll and every delayed note
  useEffect(
    () => () => {
      stopBgm();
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
  const flash = () => {
    flashRef.current?.animate(
      [{ opacity: reducedMotion ? 0.4 : 1 }, { opacity: reducedMotion ? 0.4 : 0.85, offset: 0.15 }, { opacity: 0 }],
      { duration: 900, easing: 'ease-out' },
    );
  };
  /** Where a blast goes off: at the bomb as drawn right now */
  const blastAt = (id: string, final: boolean): Snapshot['boom'] => {
    const a = actors.get(id);
    const b = loop.bomb;
    const x = a ? (a.x + b.x) / 2 : size.w / 2;
    const y = a ? (a.y - a.s * 0.5 + b.y) / 2 : size.h / 2;
    loop.boomKey++;
    return { at: [{ id, x, y }], size: size.h * (final ? 0.46 : 0.38), key: loop.boomKey };
  };

  const handle = (e: BombEvent) => {
    if (e.type === 'round') {
      loop.bombGone = false;
      loop.beatAcc = 0;
      setLive(band > 1 ? `${e.round}번째 폭탄, 남은 ${e.alive}명` : `폭탄 돌리기, 남은 ${e.alive}명`);
      loop.sides.clear();
      loop.arcOn = false;
      setSnap((s) => ({ ...s, holder: e.holder, round: e.round, alive: e.alive, last: undefined, pass: undefined }));
    } else if (e.type === 'hop') {
      bombSfx.bombHop(e.heat);
      throwArc(e.from, e.to);
      setSnap((s) => ({ ...s, holder: e.to, pass: { from: e.from, to: e.to, count: (s.pass?.count ?? 0) + 1 } }));
    } else if (e.type === 'brink') {
      loop.stopDrum = sound.playDrumroll(BRINK / (fastRef.current ? 2 : 1));
      setLive(`${nameOf(e.holder)} 손에서 터지기 직전`);
      setSnap((s) => ({ ...s, brinkHolder: e.holder }));
    } else if (e.type === 'blast') {
      const boom = blastAt(e.id, e.final);
      loop.bombGone = true;
      loop.stopDrum?.();
      if (e.final) bombSfx.bigBlast();
      else bombSfx.blast();
      shake();
      flash();
      later(shake, 700);
      setLive(`${nameOf(e.id)} 펑, 당첨`);
      setSnap((s) => ({
        ...s,
        holder: '',
        brinkHolder: '',
        alive: game.alive.length,
        blown: { ...s.blown, [e.id]: e.rank },
        // the last one blown stays where it went off
        left: e.final ? s.left : [...s.left, e.id],
        last: { id: e.id, rank: e.rank },
        boom,
      }));
    } else if (e.type === 'finish') {
      loop.done = true;
      loop.stopDrum?.();
      stopBgm();
      if (n > 1) later(() => bombSfx.blast(), 650);
      const name = e.targets.map(nameOf).join(', ');
      setLive(n > 1 ? `${name} ${targetLabel} 당첨` : `${name} 당첨`);
      const ranks = Object.fromEntries(game.players.map((p) => [p.participant.id, p.rank ?? 0]));
      setSnap((s) => ({ ...s, holder: '', brinkHolder: '', alive: 0, targetIds: e.targets, ranks }));
      later(() => setRevealed(true), n > 1 ? REVEAL_DELAY : 100);
      later(() => celebrate({ particles: 110 }), n > 1 ? 1300 : 300);
      later(() => onFinishRef.current(game.results()), RESULT_DELAY);
    }
  };

  useGameLoop((dt, ts) => {
    if (startedRef.current && !loop.done) {
      const step = dt * (fastRef.current ? 2 : 1);
      for (const e of game.update(step)) handle(e);
      if (!loop.done && game.phase === 'fuse') {
        const heat = game.heat;
        if (game.isFinalRound && heat >= TENSE && !loop.finalCue) {
          loop.finalCue = true;
          setBgmFinal(); // the music's 마지막 구간
        }
        // Heartbeat once the fuse is half gone, faster as it burns
        if (heat >= 0.4) {
          loop.beatAcc += step;
          if (loop.beatAcc >= 0.78 - 0.4 * heat) {
            loop.beatAcc = 0;
            bombSfx.heartbeat(heat);
            loop.lastBeat = ts;
          }
        }
      }
      if (ts - loop.lastUi > 100 || loop.done) {
        loop.lastUi = ts;
        setTick((t) => t + 1);
      }
    }
    draw(ts);
  }, true);

  /** Still on the platform: everyone but the ones blown up before the last round */
  const onTop = game.players.filter((p) => !snap.left.includes(p.participant.id));
  const placeKey = snap.left.join();
  /** The words and the big fuse in the middle, clear of everyone on the platform */
  const middle = useMemo(
    () =>
      middleOf(
        scene,
        seatSpots(scene, onTop.length, false),
        // the shell in the hands once the fuse is gone
        (s) => bombW * Math.min(MOST_IN_HAND, (s * IN_HAND) / bombW) * (1 + HOT_GROW) * SHELL,
      ),
    [scene, onTop.length, bombW],
  );
  const rope = useMemo(() => ropeOf(middle.w, middle.u * MIDDLE_ROWS.rope), [middle]);
  const ropeRef = useLatest(rope);
  const placedFor = useRef<unknown>(null);
  // Whoever is left spreads out and grows; the ones blown up fly off behind the platform
  useLayoutEffect(() => {
    const now = gameNow();
    const jump = placedFor.current !== scene || reducedMotion;
    placedFor.current = scene;
    const speed = fastRef.current ? 2 : 1;
    const go = (id: string, to: Spot, away: boolean) => {
      const a = actors.get(id);
      if (!a || jump) {
        actors.set(id, { ...to, from: to, to, t0: now, dur: 1, hop: 0, spin: 0, away });
        return;
      }
      if (a.to.x === to.x && a.to.y === to.y && a.to.s === to.s) return;
      const leaving = away && !a.away;
      a.from = { x: a.x, y: a.y, s: a.s };
      a.to = to;
      a.t0 = now;
      a.dur = (leaving ? 1150 : 520) / speed;
      a.hop = scene.h * (leaving ? 0.34 : 0.035);
      a.spin = leaving ? (to.x < a.x ? -1 : 1) * 720 : 0;
      a.away = away;
    };
    const ids = onTop.map((p) => p.participant.id);
    const spots = nearestTurn(
      seatSpots(scene, ids.length, false),
      ids.map((id) => actors.get(id)),
    );
    ids.forEach((id, i) => go(id, spots[i], false));
    snap.left.forEach((id, i) => go(id, backSpot(scene, i, Math.max(1, band - 1)), true));
    for (const els of actorEls.values()) els.half = (els.tag?.offsetWidth ?? 0) / 2;
    draw(now);
    // `placeKey` stands for who is where; `draw` reads refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, placeKey]);

  /**
   * Where a player holds the bomb: beside the body, on the side towards the middle, so face and name stay clear.
   * `grow` swells it past its size in the hands; `side` is the way its fuse points (away from the holder).
   */
  const handOf = (id: string, grow: number) => {
    const a = actors.get(id);
    const { cx, cy, ry } = sceneRef.current;
    if (!a) return { x: cx, y: cy - ry * 0.46, k: 1, side: 1 };
    const side = loop.sides.get(id) ?? (a.x > cx + 1 ? -1 : 1);
    // a big holder (the last few) keeps it near its size on the mat, or it would take the middle
    const k = Math.min(MOST_IN_HAND, (a.s * IN_HAND) / bombWRef.current) * grow;
    const r = bombWRef.current * k * SHELL;
    // clear of the body as drawn: it swells in the brink
    const swell =
      game.phase === 'brink' && game.holder === id ? 1 + BRINK_GROW * Math.min(1, game.brinkT * 2) : HOLD_GROW;
    return { x: a.x + side * (a.s * swell * 0.44 + r), y: a.y - a.s * 0.36, k, side };
  };

  /** How much the bomb has swelled right now (as in draw) */
  const growNow = () => 1 + game.heat * HOT_GROW + (game.phase === 'brink' ? game.brinkT * BRINK_SWELL : 0);

  /**
   * A throw from `from` to `to`: the catcher holds it on the side it comes from (unless the hot bomb would leave the
   * field there), and the path it flies stays on the stage a moment.
   */
  const throwArc = (from: string, to: string) => {
    const sc = sceneRef.current;
    const a = actors.get(to);
    const grow = growNow();
    const start = handOf(from, grow);
    if (a) {
      let side = start.x < a.x ? -1 : 1;
      const k = Math.min(MOST_IN_HAND, (a.s * IN_HAND) / bombWRef.current) * (1 + HOT_GROW);
      const r = bombWRef.current * k * SHELL;
      // the shell and the fuse sticking out past it
      const far = a.x + side * (a.s * HOLD_GROW * 0.44 + r * 2.25);
      if (far < 0 || far > sc.w) side = -side;
      loop.sides.set(to, side);
    }
    const end = handOf(to, grow);
    const g = arcRef.current;
    loop.arcOn = !!g;
    if (!g) return;
    const lift = sc.ry * 0.22 + Math.hypot(end.x - start.x, end.y - start.y) * 0.3;
    const pts: string[] = [];
    // short of the hands at both ends: the bomb sits there
    for (let i = 0; i <= 16; i++) {
      const t = 0.1 + (i / 16) * 0.74;
      const x = start.x + (end.x - start.x) * t;
      const y = start.y + (end.y - start.y) * t - Math.sin(Math.PI * t) * lift;
      pts.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    const d = `M${pts.join('L')}`;
    g.querySelectorAll('path').forEach((p) => p.setAttribute('d', d));
  };

  const draw = (ts: number) => {
    const sc = sceneRef.current;
    const isLive = startedRef.current;
    const still = reducedMotion;
    const playing = isLive && !!game.holder && (game.phase === 'fuse' || game.phase === 'brink');
    const brink = game.phase === 'brink';
    const heat = isLive && !loop.done ? game.heat : 0;

    // players
    const base = baseRef.current;
    for (const { participant, blownIn } of game.players) {
      const id = participant.id;
      const a = actors.get(id);
      const els = actorEls.get(id);
      if (!a || !els?.wrap || !els.body) continue;
      const t = Math.min(1, Math.max(0, (ts - a.t0) / a.dur));
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      a.x = a.from.x + (a.to.x - a.from.x) * e;
      a.y = a.from.y + (a.to.y - a.from.y) * e;
      a.s = a.from.s + (a.to.s - a.from.s) * e;
      const lift = t < 1 ? Math.sin(Math.PI * t) * a.hop : 0;
      let turn = t < 1 ? a.spin * e : 0;
      let k = a.s / base;
      const ph = a.to.x * 0.037;
      const holds = playing && game.holder === id;
      if (holds && brink) k *= 1 + BRINK_GROW * Math.min(1, game.brinkT * 2);
      if (!still && t >= 1 && !a.away && !loop.done && !blownIn) {
        // the holder trembles harder as the fuse burns; the rest sway
        turn = Math.sin(ts / (holds ? 55 : 420) + ph) * (holds ? 2.5 + heat * 4 : 2);
        if (holds && !brink) k *= HOLD_GROW;
      }
      moveLayer(els.wrap, `translate3d(${a.x}px, ${a.y - lift}px, 0) scale(${k})`, k);
      moveLayer(els.body, `rotate(${turn}deg)`, k);
      const depth = 11 + Math.round(Math.min(1, Math.max(0, (a.y - sc.cy + sc.ry) / (2 * sc.ry))) * 8);
      els.wrap.style.zIndex = String(a.away ? (t < 0.55 ? 21 : 5) : holds && brink ? 20 : depth);
      if (els.tag) {
        const tx = Math.max(els.half, Math.min(sc.w - els.half, a.x));
        const ty = a.away ? Math.min(a.y - 2, rimAt(sc, a.x) - sc.tag) : a.y + sc.tag * 0.2;
        moveLayer(els.tag, `translate3d(${tx}px, ${ty}px, 0) translateX(-50%)`);
        // over the bomb: a name is never hidden by it
        els.tag.style.zIndex = a.away ? '6' : '31';
        els.tag.style.opacity = t < 1 && a.spin ? '0' : '1';
      }
    }

    // light: redder as the fuse burns, flaring with the heartbeat
    const beat = still ? 0.4 : Math.exp(-(ts - loop.lastBeat) / 170);
    if (heatRef.current) {
      const glow = loop.bombGone || loop.done ? 0 : Math.min(1, heat * 0.8 + (heat >= 0.4 ? beat * 0.25 : 0));
      heatRef.current.style.opacity = String(glow);
    }

    // the bomb: in the holder's hands, flying between hands, or on the mat between rounds
    const restAt = { x: sc.cx, y: sc.cy - sc.ry * 0.46, k: 1, side: 1 };
    const grow = isLive && !loop.done ? growNow() : 1;
    let at = restAt;
    let arc = 0;
    let spin = 0;
    if (playing) {
      const to = handOf(game.holder, grow);
      const from = game.hopFrom ? handOf(game.hopFrom, grow) : restAt;
      const t = game.flightT;
      arc = t < 1 ? Math.sin(Math.PI * t) : 0;
      const lift = arc * (sc.ry * 0.22 + Math.hypot(to.x - from.x, to.y - from.y) * 0.3);
      at = {
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t - lift,
        k: from.k + (to.k - from.k) * t,
        // the fuse turns to point away from the new holder half way, hidden in a spin
        side: t < 0.5 ? from.side : to.side,
      };
      spin = t < 1 ? t * 360 * (to.x < from.x ? -1 : 1) : 0;
    }

    // the spotlight finds the holder when the fuse runs out
    const lamp = lampRef.current;
    if (lamp) {
      const a = brink && playing ? actors.get(game.holder) : undefined;
      lamp.style.opacity = a ? String(Math.min(1, game.brinkT * 3) * (0.75 + 0.25 * beat)) : '0';
      if (a) moveLayer(lamp, `translate3d(${a.x}px, 0, 0)`);
    }

    const ring = ringRef.current;
    if (ring) {
      const a = playing ? actors.get(game.holder) : undefined;
      ring.style.opacity = a && arc < 0.5 ? '1' : '0';
      if (a) moveLayer(ring, `translate3d(${a.x}px, ${a.y}px, 0) scale(${a.s / base})`, a.s / base);
    }

    const bomb = bombRef.current;
    if (bomb) {
      const shown = !loop.bombGone && !(isLive && game.phase === 'done');
      bomb.style.opacity = shown ? '1' : '0';
      if (glowRef.current) glowRef.current.style.opacity = shown ? String(isLive ? 0.35 + heat * 0.65 : 0.2) : '0';
      if (shown) {
        const b = loop.bomb;
        // throws follow the arc exactly; only the way back to the mat is eased
        const ease = playing || !b.set || still ? 1 : 0.14;
        b.x += (at.x - b.x) * ease;
        b.y += (at.y - b.y) * ease;
        b.k += (at.k - b.k) * ease;
        b.set = true;
        const throb = still ? 0 : Math.sin(ts / (190 - heat * 110)) * (0.02 + heat * 0.035);
        const shakeBy = still ? 0 : bombWRef.current * b.k * (brink ? 0.05 : heat * heat * 0.02);
        const jx = (Math.random() - 0.5) * 2 * shakeBy;
        const jy = (Math.random() - 0.5) * 2 * shakeBy;
        const tilt = still ? 0 : Math.sin(ts / (260 - heat * 160)) * (4 + heat * 7) + spin;
        const k = b.k * (1 + throb + arc * 0.12);
        moveLayer(bomb, `translate3d(${b.x + jx}px, ${b.y + jy}px, 0) rotate(${tilt}deg) scale(${k})`, k);
        // in the brink the swollen bomb is the climax: above the middle words (32)
        bomb.style.zIndex = !playing ? '15' : brink ? '33' : '30';
        if (flipRef.current) {
          const flip = `scaleX(${at.side})`;
          if (flipRef.current.style.transform !== flip) flipRef.current.style.transform = flip;
        }
        if (glowRef.current) moveLayer(glowRef.current, `translate3d(${b.x}px, ${b.y}px, 0) scale(${k})`, k);
        if (flameRef.current && !still) {
          const f = 0.8 + Math.random() * 0.5 + heat * 0.6 + (brink ? 0.4 : 0);
          flameRef.current.style.transform = `translateZ(0) scale(${f}) rotate(${Math.random() * 90}deg)`;
        }
      }
    }

    // sparks behind the throw
    const { trail } = loop;
    const bx = loop.bomb.x;
    const by = loop.bomb.y;
    if (ts - loop.trailAt > 18) {
      loop.trailAt = ts;
      trail.unshift({ x: bx, y: by });
      trail.length = Math.min(trail.length, TRAIL);
    }
    trailEls.current.forEach((el, i) => {
      if (!el) return;
      const p = trail[i];
      const on = playing && !still && p && Math.hypot(p.x - bx, p.y - by) > sc.ry * 0.12;
      el.style.opacity = on ? String(0.85 * (1 - i / TRAIL)) : '0';
      if (on) moveLayer(el, `translate3d(${p.x}px, ${p.y}px, 0) scale(${1 - (i / TRAIL) * 0.75})`);
    });

    // the latest throw's path, fading after the catch
    if (arcRef.current) {
      const since = game.sinceHop - game.flight;
      const op = playing && loop.arcOn ? 0.95 * Math.min(1, Math.max(0, 1 - since / ARC_FADE)) : 0;
      arcRef.current.style.opacity = op.toFixed(3);
    }

    // the big fuse in the middle burns with the heat; once it is gone the spark at its end flares
    const r = ropeRef.current;
    const { cover, inner, spark, flame } = ropeEls;
    if (cover && inner && spark) {
      const lit = playing && !loop.bombGone;
      const burnt = lit ? Math.min(1, heat) : 0;
      const x = r.x0 + (r.x1 - r.x0) * burnt;
      // the rope shows right of the spark only
      const cut = burnt > 0 ? x : 0;
      cover.style.transform = `translate3d(${cut}px, 0, 0)`;
      inner.style.transform = `translate3d(${-cut}px, 0, 0)`;
      const full = burnt >= 1;
      spark.style.opacity = lit ? '1' : '0';
      moveLayer(spark, `translate3d(${x}px, ${r.yAt(x)}px, 0) scale(${full ? 1.12 + beat * 0.18 : 1})`);
      if (flame && lit && !still) {
        const f = full ? 1.05 + Math.random() * 0.45 : 0.8 + Math.random() * 0.3;
        flame.style.transform = `translateZ(0) scale(${f}) rotate(${Math.random() * 90}deg)`;
      }
    }
  };

  // ---- derived UI ----
  const { phase } = game;
  const decided = snap.targetIds.length > 0;
  const brinkNow = !!snap.brinkHolder;
  const heatNow = started && !decided ? game.heat : 0;
  const hot = phase === 'fuse' && heatNow >= 1;
  const holder = !decided && started ? snap.holder : '';

  // The middle of the mat: the latest throw over the big fuse, or who just went off between rounds
  const showMiddle = n > 1 && !decided;
  const roundWord = band > 1 ? `${Math.max(1, snap.round)}번째 폭탄` : '';
  let nthText = roundWord;
  let pass: { from?: string; to: string } | null = null;
  let title = '';
  let under = '터질 때 쥔 사람이 당첨';
  let tone: 'out' | 'hot' | 'plain' = 'plain';
  if (phase === 'pause' && snap.last) {
    const nextFinal = game.isFinalRound && game.pauseRemaining < 0.9;
    [nthText, title, under, tone] = nextFinal
      ? ['', '마지막 폭탄!', `남은 ${snap.alive}명 중 한 명`, 'hot']
      : ['', `${nameOf(snap.last.id)} 펑!`, `${snap.last.rank}등 당첨`, 'out'];
  } else if (holder) {
    pass = snap.pass ? { from: nameOf(snap.pass.from), to: nameOf(holder) } : { to: nameOf(holder) };
    const nth = snap.pass ? `${snap.pass.count}번째 전달` : '점화';
    nthText = roundWord ? `${roundWord} · ${nth}` : nth;
    if (brinkNow) under = '';
    else if (hot) [under, tone] = ['언제든 터진다!', 'hot'];
  } else {
    title = roundWord || '누가 터질까?';
  }
  const textMin = size.w >= 600 ? 16 : 11;
  const { u } = middle;
  const fit = (ems: number, most: number) => Math.max(textMin, Math.min(most, (middle.w * 0.96) / Math.max(1, ems)));
  const emsOf = (text: string) => [...text].reduce((w, c) => w + (c > '~' ? 0.98 : 0.5), 0);
  const passSize = pass
    ? fit(emsOf(pass.from ?? '') + emsOf(pass.to) + (pass.from ? 1.5 : 1.2), u * 0.25)
    : fit(emsOf(title), u * 0.25);
  const rowH = (share: number, font: number) => Math.max(u * share, font * 1.2);
  const countSize = fit(emsOf(nthText), u * 0.13);
  const underSize = fit(emsOf(under), tone === 'hot' ? u * 0.2 : u * 0.13);
  const passKey = snap.pass?.count ?? 0;
  // each throw bumps the names (no fade: a still frame always reads them)
  useEffect(() => {
    if (!passKey || reducedMotion) return;
    passRef.current?.animate([{ transform: 'scale(1.16)' }, { transform: 'scale(1)' }], {
      duration: 220,
      easing: 'ease-out',
    });
  }, [passKey, reducedMotion]);

  // HUD: who has the bomb right now
  let danger: React.ReactNode = null;
  if (decided) {
    danger = <DangerPill locked label="당첨 확정:" name={snap.targetIds.map(nameOf).join(', ')} />;
  } else if (started && n > 1) {
    danger = holder ? (
      <div className="stage-chip" data-tone="pay">
        <Bomb aria-hidden className="size-[1.1em]" />
        폭탄
        <span className="font-black">{nameOf(holder)}</span>
      </div>
    ) : (
      <div className="stage-chip">
        <Bomb aria-hidden className="size-[1.1em]" />
        {band > 1 ? `폭탄 ${Math.min(band, snap.round + 1)}/${band}` : '폭탄 점화'}
      </div>
    );
  }

  const heat = Math.round((brinkNow ? 1 : heatNow) * HEAT_STEPS) / HEAT_STEPS;

  // standings: those still in (seat order) and the ones blown up under them; at the end, every rank
  const heldOf = new Map(game.players.map((p) => [p.participant.id, p.held]));
  const boardRows: StageRow[] = [...game.players]
    .sort((a, b) => {
      const ra = (decided ? snap.ranks[a.participant.id] : snap.blown[a.participant.id]) ?? 0;
      const rb = (decided ? snap.ranks[b.participant.id] : snap.blown[b.participant.id]) ?? 0;
      if (!ra && !rb) return a.seat - b.seat;
      if (!ra) return -1;
      if (!rb) return 1;
      return ra - rb;
    })
    .map(({ participant }) => {
      const id = participant.id;
      const rank = decided ? snap.ranks[id] : snap.blown[id];
      const secs = `${(heldOf.get(id) ?? 0).toFixed(1)}초`;
      let tone: StageTone = 'idle';
      let status = secs;
      let mood: StageRow['mood'];
      if (snap.targetIds.includes(id)) [tone, status, mood] = ['pay', '당첨', 'dizzy'];
      else if (decided) [tone, mood] = ['safe', 'happy'];
      else if (snap.blown[id]) [tone, status, mood] = ['out', '펑', 'dizzy'];
      else if (holder === id) [tone, status, mood] = ['pay', '폭탄', 'shock'];
      // no live position: the survivors' order by held time says nothing about who goes off next
      return { participant, rank: rank ? `${rank}등` : '', status, tone, mood };
    });

  /** Room for a name under those who left; otherwise their rank alone */
  const backNames = size.w > 700;
  const payers = snap.targetIds.map(nameOf).join(' · ');

  return (
    <GameShell
      game={meta}
      mood={decided ? 'win' : brinkNow || (phase === 'fuse' && heatNow >= TENSE) ? 'tense' : 'calm'}
      count={count}
      goText="폭탄 점화!"
      elapsed={game.elapsed}
      remaining={{ left: decided ? n - snap.targetIds.length : snap.alive, total: n, label: '남은' }}
      fast={fast}
      onToggleFast={toggleFast}
      music
      onCancel={onCancel}
      danger={danger}
    >
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
      <StageLayout
        phoneHeight={n > 8 ? 'min(112vw, 50dvh)' : 'min(112vw, 54dvh)'}
        board={<StageBoard rows={boardRows} note={n > 1 && '쥔 시간이 짧을수록 높은 등수'} />}
      >
        <div ref={shakeRef} className="absolute inset-0">
          <div ref={fieldRef} className="absolute inset-0">
            {/* the spotlight on the holder when the fuse runs out; it flares with the heartbeat */}
            <div
              ref={lampRef}
              className="absolute left-0 pointer-events-none"
              style={{ top: -size.h * 0.2, width: 0, height: 0, opacity: 0, zIndex: 9 }}
              aria-hidden
            >
              <div
                className="absolute"
                style={{
                  left: -scene.px * 0.55,
                  width: scene.px * 1.1,
                  height: scene.cy + scene.ry + size.h * 0.2,
                  background: 'linear-gradient(rgba(255, 214, 140, 0.6), rgba(255, 190, 110, 0.08))',
                  clipPath: 'polygon(42% 0, 58% 0, 100% 88%, 80% 100%, 20% 100%, 0 88%)',
                }}
              />
            </div>
            <Platform scene={scene} />
            {/* the bomb's heat on the boards and the ground around them */}
            <div
              ref={heatRef}
              className="absolute pointer-events-none will-change-[opacity]"
              style={{
                left: scene.cx - scene.px * 1.5,
                top: scene.cy - scene.py * 1.7,
                width: scene.px * 3,
                height: scene.py * 3.4,
                zIndex: 10,
                opacity: 0,
                background:
                  'radial-gradient(closest-side, rgba(255, 92, 20, 0.8), rgba(225, 20, 40, 0.5) 55%, rgba(225, 20, 40, 0))',
              }}
              aria-hidden
            />
            {/* the bomb's own light, behind the players: their faces stay clear */}
            <div ref={glowRef} className="absolute left-0 top-0 w-0 h-0" style={{ zIndex: 10 }} aria-hidden>
              <div
                className="absolute rounded-full"
                style={{
                  width: bombW * 2.4,
                  height: bombW * 2.4,
                  left: -bombW * 1.2,
                  top: -bombW * 1.2,
                  background: 'radial-gradient(closest-side, rgba(255, 150, 40, 0.9), rgba(255, 60, 30, 0))',
                }}
              />
            </div>
            {/* the latest throw's path, under the players: it never covers a face */}
            <svg
              className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
              style={{ zIndex: 10 }}
              aria-hidden
            >
              <defs>
                <marker
                  id="bomb-arc-head"
                  viewBox="0 0 10 10"
                  refX="5"
                  refY="5"
                  markerWidth="3.2"
                  markerHeight="3.2"
                  orient="auto-start-reverse"
                >
                  <path d="M0 0 L10 5 L0 10 Z" fill="#FFC145" stroke="#3B0712" strokeWidth="1.2" />
                </marker>
              </defs>
              <g ref={arcRef} style={{ opacity: 0 }}>
                <path
                  fill="none"
                  stroke="#3B0712"
                  strokeOpacity="0.55"
                  strokeWidth={bombW * 0.11}
                  strokeLinecap="round"
                />
                <path
                  fill="none"
                  stroke="#FFC145"
                  strokeWidth={bombW * 0.065}
                  strokeLinecap="round"
                  strokeDasharray={`${bombW * 0.13} ${bombW * 0.11}`}
                  markerEnd="url(#bomb-arc-head)"
                />
              </g>
            </svg>
            {/* who has the bomb right now */}
            <div ref={ringRef} className="absolute left-0 top-0 w-0 h-0" style={{ zIndex: 11 }} aria-hidden>
              <div
                className="absolute rounded-[50%] bg-rose-500/80 border-rose-100"
                style={{
                  left: -baseS * 0.5,
                  top: -baseS * 0.21,
                  width: baseS,
                  height: baseS * 0.36,
                  borderWidth: baseS * 0.022,
                }}
              />
            </div>

            {game.players.map(({ participant }) => {
              const id = participant.id;
              const burnt = !!snap.blown[id];
              const holds = holder === id;
              const away = snap.left.includes(id);
              const survived = decided && !burnt;
              const els = () => {
                const cur = actorEls.get(id) ?? { wrap: null, body: null, tag: null, half: 0 };
                actorEls.set(id, cur);
                return cur;
              };
              return (
                <React.Fragment key={id}>
                  <div
                    ref={(el) => {
                      els().wrap = el;
                    }}
                    className="absolute left-0 top-0 w-0 h-0 pointer-events-none"
                  >
                    {/* a cushion in the member's color */}
                    <div
                      className={`absolute rounded-[50%] ${away ? 'opacity-0' : ''}`}
                      style={{
                        left: -baseS * 0.36,
                        top: -baseS * 0.155,
                        width: baseS * 0.72,
                        height: baseS * 0.25,
                        background: colorOf(participant).solid,
                        borderBottom: `${baseS * 0.035}px solid rgba(0, 0, 0, 0.35)`,
                      }}
                    />
                    <div
                      ref={(el) => {
                        els().body = el;
                      }}
                      className="absolute"
                      style={{
                        left: -baseS / 2,
                        top: -baseS * 0.98,
                        width: baseS,
                        height: baseS,
                        transformOrigin: '50% 60%',
                      }}
                    >
                      <div
                        className="origin-top-left"
                        style={
                          {
                            width: 80,
                            height: 80,
                            // the stage rebases Tailwind's spacing on wide screens; `lg` must stay 80px here
                            '--spacing': '4px',
                            transform: `scale(${baseS / 80})`,
                            filter: burnt ? 'brightness(0.62) saturate(0.55)' : undefined,
                          } as React.CSSProperties
                        }
                      >
                        <MemberCharacter
                          participant={participant}
                          size="lg"
                          isWinner={n === 1}
                          mood={
                            burnt
                              ? 'dizzy'
                              : holds
                                ? 'shock'
                                : survived || (brinkNow && started) || (phase === 'pause' && snap.last)
                                  ? 'happy'
                                  : hot
                                    ? 'sweat'
                                    : 'normal'
                          }
                          showDust={false}
                        />
                      </div>
                      {burnt && <Soot />}
                    </div>
                  </div>
                  <span
                    ref={(el) => {
                      els().tag = el;
                    }}
                    className={`absolute left-0 top-0 whitespace-nowrap px-1.5 rounded-md text-xs font-black leading-tight pointer-events-none ${
                      away ? '' : 'sm:text-sm'
                    } ${burnt || holds ? 'bg-rose-600 text-white' : 'bg-slate-950/80 text-white'}`}
                  >
                    {away && `${snap.blown[id]}등`}
                    {away && backNames && ' '}
                    {(!away || backNames) && participant.name}
                  </span>
                </React.Fragment>
              );
            })}

            {/* the middle of the mat: who threw it to whom, the big fuse, what it means. Over a bomb flying across
                (none is held there: `middleOf`), under the name tags it keeps clear of */}
            {showMiddle && (
              <div
                className="absolute flex flex-col items-center text-center font-black whitespace-nowrap pointer-events-none"
                style={{
                  left: scene.cx - middle.w / 2,
                  width: middle.w,
                  top: middle.top,
                  zIndex: 32,
                  textShadow: '0 2px 0 #3B0712, 0 0 6px #3B0712, 0 0 12px #3B0712',
                }}
              >
                <div
                  className="relative z-[1] flex items-end text-amber-200"
                  style={{ height: rowH(MIDDLE_ROWS.count, countSize), fontSize: countSize, lineHeight: 1.2 }}
                >
                  {nthText}
                </div>
                <div
                  className="relative z-[1] flex items-center justify-center"
                  style={{ height: rowH(MIDDLE_ROWS.pass, passSize), fontSize: passSize, lineHeight: 1.15 }}
                >
                  {pass ? (
                    <div ref={passRef} className="flex items-center gap-[0.18em]">
                      {pass.from ? (
                        <>
                          <span className="text-white">{pass.from}</span>
                          <ArrowRight aria-hidden className="size-[1em] text-amber-300" strokeWidth={3.2} />
                        </>
                      ) : (
                        <Bomb aria-hidden className="size-[0.95em] text-amber-300" strokeWidth={2.8} />
                      )}
                      <span className="text-rose-300">{pass.to}</span>
                    </div>
                  ) : (
                    <div key={title} className={`animate-pop-in ${tone === 'hot' ? 'text-amber-300' : 'text-white'}`}>
                      {title}
                    </div>
                  )}
                </div>
                <div style={{ height: u * MIDDLE_ROWS.gap }} />
                <FuseRope rope={rope} els={ropeEls} />
                <div style={{ height: u * MIDDLE_ROWS.gap2 }} />
                <div
                  key={under}
                  className={`${tone === 'hot' ? 'text-amber-300 animate-pop-in' : tone === 'out' ? 'text-rose-200' : 'text-white'}`}
                  style={{ height: rowH(MIDDLE_ROWS.under, underSize), fontSize: underSize, lineHeight: 1.2 }}
                >
                  {under}
                </div>
              </div>
            )}

            {Array.from({ length: TRAIL }, (_, i) => (
              <div
                key={i}
                ref={(el) => {
                  trailEls.current[i] = el;
                }}
                className="absolute left-0 top-0 w-0 h-0 opacity-0 pointer-events-none"
                style={{ zIndex: 28 }}
                aria-hidden
              >
                <div
                  className="absolute rounded-full bg-orange-400"
                  style={{ width: bombW * 0.3, height: bombW * 0.3, left: -bombW * 0.15, top: -bombW * 0.15 }}
                />
              </div>
            ))}

            <div ref={bombRef} className="absolute left-0 top-0 w-0 h-0 pointer-events-none" aria-hidden>
              {/* anchored at the shell's centre (BombArt: 50, 60) */}
              <div ref={flipRef} className="absolute left-0 top-0 w-0 h-0">
                <div className="absolute" style={{ width: bombW, height: bombW, left: -bombW / 2, top: -bombW * 0.6 }}>
                  <BombArt heat={heat} lit={started && !decided} flameRef={flameRef} />
                </div>
              </div>
            </div>

            {snap.boom?.at.map((p) => (
              <Blast key={`${snap.boom!.key}-${p.id}`} x={p.x} y={p.y} size={snap.boom!.size} big />
            ))}

            {brinkNow && (
              <StageCall id="brink" tone="pay" at="bottom">
                <Bomb aria-hidden />
                {`터진다! ${nameOf(snap.brinkHolder)} 손에서…`}
              </StageCall>
            )}
            {decided && revealed && (
              <StageCard
                at="bottom"
                tone={n > 1 ? 'pay' : 'win'}
                title={
                  <>
                    {n > 1 ? <Bomb aria-hidden /> : <Crown aria-hidden />}
                    {n === 1 ? payers : band > 1 ? '펑!' : `${payers} 펑!`}
                  </>
                }
                sub={n > 1 ? `${targetLabel} 당첨` : '참가자 한 명 · 당첨'}
              >
                {band > 1 && payers}
              </StageCard>
            )}

            <div ref={flashRef} className="absolute -inset-[45%] bg-orange-50 opacity-0 pointer-events-none z-50" />
          </div>
        </div>
      </StageLayout>
    </GameShell>
  );
};
