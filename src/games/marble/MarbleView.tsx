import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Video } from 'lucide-react';
import { GameViewProps } from '../../types';
import { BALL_R, Ball, MarbleSimulation, WORLD_W } from './engine';
import { meta } from './meta';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { isTv } from '../../utils/tv';
import { resolveTargetRank } from '../../utils/rank';
import { groupWord } from '../../data/betItems';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { StageBoard, StageLayout, type StageRow, type StageTone } from '../stage/Stage';
import { celebrate, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { ClimaxCaption, PhotoFlash, PhotoFrame, useArrivalClimax } from '../shared/climax';
import { BallArtSource, emojiArt } from './ballArt';
import { type DrawOpts, type Scene, TOP, bottomOf, createScene, drawScene, stepScene } from './scene';

/** World units above the finish line where the deciding build-up starts (the last funnel) */
const BUILD_ZONE = 330;
/** Max camera zoom on the contenders */
const CLIMAX_ZOOM = 1.75;
/** Zoom on a ball far from all the others */
const ALONE_ZOOM = 1.35;
/** The whole course width is in view, with at least this much side wall beside it (course units) */
const WALL_WIDE = 36;
const WALL_PHONE = 9;
/** On a screen much wider than tall the course may not grow past this height in view (course units) */
const MIN_VIEW_H = 300;
/** Course width shown by the leader's camera */
const PIP_VIEW_W = 190;

/** The stage's two-column breakpoint (stage.css) */
const WIDE = '(min-width: 1024px)';
const onWide = (fn: () => void) => {
  const q = window.matchMedia(WIDE);
  q.addEventListener('change', fn);
  return () => q.removeEventListener('change', fn);
};

/**
 * The main canvas runs under the HUD and out to the stage's edges; `fx`…`fh` is the part of it that stays clear, where
 * the camera keeps its subjects. Sizes in CSS px, kept up to date by a ResizeObserver.
 */
interface Surface {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  fx: number;
  fy: number;
  fw: number;
  fh: number;
  /** Name tag size */
  tagPx: number;
}

/** Sizes a canvas's pixels to its box; the 2d context then draws in CSS px */
function fitCanvas(canvas: HTMLCanvasElement, w: number, h: number) {
  // the TV fills the whole screen from this canvas every frame: its 1280-wide layout is sharp enough from the sofa
  const dpr = isTv ? 1 : Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.getContext('2d')!.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export const MarbleView: React.FC<GameViewProps> = ({ participants, targetRank, targetCount, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const onFinishRef = useLatest(onFinish);
  const startedRef = useLatest(started);
  const { byId } = usePlayers(participants);

  const simRef = useRef<MarbleSimulation | null>(null);
  if (!simRef.current) simRef.current = new MarbleSimulation(participants);
  const sim = simRef.current;

  const n = participants.length;
  const target = resolveTargetRank(targetRank, n);
  const betCount = Math.max(1, Math.min(targetCount, n - target + 1));

  const [art] = useState(() => emojiArt(participants));
  const [artReady, setArtReady] = useState(false);
  const onArtDone = useCallback(() => setArtReady(true), []);
  const sceneRef = useRef<Scene | null>(null);
  if (!sceneRef.current) sceneRef.current = createScene(sim, art, prefersReducedMotion());

  const wide = useSyncExternalStore(onWide, () => window.matchMedia(WIDE).matches);
  const fieldRef = useRef<HTMLDivElement>(null);
  const bleedRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pipRef = useRef<HTMLCanvasElement>(null);
  const surfRef = useRef<Surface | null>(null);
  const pipSurfRef = useRef<{ ctx: CanvasRenderingContext2D; w: number; h: number } | null>(null);
  const barEls = useRef(new Map<string, HTMLElement>()).current;
  /** Live order (ids) and how many have arrived: the standings are redrawn only when these change */
  const [order, setOrder] = useState(() => sim.ranking().map((b) => b.participant.id));
  const [arrived, setArrived] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [dangerIds, setDangerIds] = useState<string[]>([]);
  const [pipOn, setPipOn] = useState(false);

  const climax = useArrivalClimax<Ball>({
    n: sim.balls.length,
    target,
    count: betCount,
    idOf: (b) => b.participant.id,
    nameOf: (b) => b.participant.name,
    isFinished: (b) => b.finished,
    orderOf: (b) => b.finishOrder,
    aheadOf: (b) => b.y,
    isNear: (front) => front.y >= sim.finishY - BUILD_ZONE,
    isClose: (up) => sim.finishY - up.y < BALL_R * 4,
    // slow motion eases off after a few seconds so a ball stuck in the last funnel doesn't drag on
    slowScale: { normal: 0.35, reduced: 0.5 },
    lerpRate: 6,
    slowCapMs: 5000,
    photoSub: '결승선 도착 순서 확인 중',
  });
  const { ctl, stage } = climax;
  const lockedIds = climax.lockedIds;
  const locked = lockedIds.length > 0;

  // per-frame state of the loop below (camera, sounds, the corner camera)
  const loop = useRef({
    reduce: prefersReducedMotion(),
    /** Course point in the middle of the clear part */
    camY: -1e9,
    camX: WORLD_W / 2,
    zoom: 1,
    lastUi: 0,
    lastOrder: 0,
    /** Arrivals the standings show */
    home: 0,
    lastPluck: 0,
    lastDanger: [] as string[],
    lastDangerSound: 0,
    done: false,
    pipShown: false,
    /** Leader's camera: its distance from the leader, closing after the lead changes hands */
    pipLag: 0,
    pipLeader: '',
    pipY: 0,
    /** The deciding ball, drawn where it crossed while the photo is checked */
    photoId: '',
    /** The last picture again, for a resize while the game is paused (the loop rests then) */
    redraw: () => {},
  });

  const pushUi = (ranking: Ball[], ts = Infinity) => {
    const L = loop.current;
    setElapsed(sim.elapsed);
    for (const b of ranking) {
      const bar = barEls.get(b.participant.id);
      if (bar) bar.style.transform = `scaleX(${Math.min(1, Math.max(0, b.y / sim.finishY))})`;
    }
    const home = ranking.filter((b) => b.finished).length;
    setArrived(home);
    // neighbours swap places many times a second: the standings follow a few times a second, arrivals at once
    if (home === L.home && ts - L.lastOrder < 300) return;
    L.home = home;
    L.lastOrder = ts === Infinity ? 0 : ts;
    setOrder((prev) => {
      const next = ranking.map((b) => b.participant.id);
      return next.join() === prev.join() ? prev : next;
    });
    // who is in danger comes from this same order, so the top line, the standings and the ringed balls always agree
    const danger = ranking.slice(target - 1, target - 1 + betCount).map((b) => b.participant.id);
    if (!ctl.lockedIds.length && danger.join() !== L.lastDanger.join()) {
      // a ball fell into the danger zone (not just an order change inside it)
      const swapped = L.lastDanger.length > 0 && danger.some((id) => !L.lastDanger.includes(id));
      if (swapped && sim.elapsed > 2 && ts - L.lastDangerSound > 600 && ctl.is('none')) {
        L.lastDangerSound = ts;
        sound.playDangerSwap();
      }
      L.lastDanger = danger;
      setDangerIds(danger);
    }
  };

  const finishRound = () => {
    const L = loop.current;
    if (L.done) return;
    L.done = true;
    pushUi(sim.ranking());
    sound.playVictoryFanfare();
    later(() => onFinishRef.current(sim.results()), 1500);
  };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const field = fieldRef.current!;
    const bleed = bleedRef.current!;
    const stageEl = field.closest<HTMLElement>('.game-stage') ?? field;
    const surf: Surface = { ctx: canvas.getContext('2d')!, w: 0, h: 0, fx: 0, fy: 0, fw: 0, fh: 0, tagPx: 12 };
    const resize = () => {
      const f = field.getBoundingClientRect();
      const s = stageEl.getBoundingClientRect();
      const wideNow = window.matchMedia(WIDE).matches;
      const left = f.left - s.left;
      const top = f.top - s.top;
      const right = wideNow ? 0 : s.right - f.right;
      const bottom = wideNow ? s.bottom - f.bottom : 0;
      Object.assign(bleed.style, {
        left: `${-left}px`,
        top: `${-top}px`,
        right: `${-right}px`,
        bottom: `${-bottom}px`,
      });
      surf.w = f.width + left + right;
      surf.h = f.height + top + bottom;
      surf.fx = wideNow ? left : 0;
      surf.fy = top;
      surf.fw = wideNow ? f.width : surf.w;
      surf.fh = f.height;
      // the stage's pixel (`--su`, stage.css) on a wide screen
      const su = Math.min(2.4, Math.max(0.85, Math.min(window.innerWidth / 1280, window.innerHeight / 720)));
      surf.tagPx = wideNow ? 17 * su : 12;
      fitCanvas(canvas, surf.w, surf.h);
      loop.current.redraw();
    };
    resize();
    surfRef.current = surf;
    const ro = new ResizeObserver(resize);
    ro.observe(field);
    ro.observe(stageEl);
    return () => {
      ro.disconnect();
      surfRef.current = null;
    };
  }, []);

  // the leader's camera sits in the standings on a wide screen and in the field's corner on a phone
  useEffect(() => {
    const pip = pipRef.current!;
    const surf = { ctx: pip.getContext('2d')!, w: 0, h: 0 };
    const resize = () => {
      surf.w = pip.clientWidth;
      surf.h = pip.clientHeight;
      fitCanvas(pip, surf.w, surf.h);
    };
    resize();
    pipSurfRef.current = surf;
    const ro = new ResizeObserver(resize);
    ro.observe(pip);
    return () => {
      ro.disconnect();
      pipSurfRef.current = null;
    };
  }, [wide]);

  // Draws every frame (also before the start); the course only moves once started
  useGameLoop((dt, ts) => {
    const surf = surfRef.current;
    if (!surf) return;
    const L = loop.current;
    const { reduce } = L;
    const scene = sceneRef.current!;

    // ---- photo finish: everything holds still, then the verdict ----
    if (ctl.photoStep(ts) === 'verdict') {
      L.photoId = '';
      pushUi(sim.ranking());
      if (sim.isFinished) finishRound();
    }

    const decisive = ctl.decisive;
    if (startedRef.current && !sim.isFinished && !ctl.is('photo')) {
      // build-up: the next arrival decides the bet rank and the front contender reaches the last funnel
      ctl.build(ts, sim.ranking());
      const timeScale = ctl.timeScale(ts, dt);

      const steps = fastRef.current ? 2 : 1;
      for (let i = 0; i < steps && !ctl.is('photo'); i++) {
        const ev = sim.update(dt * timeScale);
        stepScene(scene, sim, ev, dt * timeScale, ts);
        if (ev.bumperHits > 0 && ts - L.lastPluck > 70) {
          L.lastPluck = ts;
          sound.playPluck(0.4 + Math.random() * 0.6);
        }
        for (const b of ev.newlyFinished) {
          if (b.finishOrder === 1) {
            if (decisive !== 1)
              celebrate({ particles: 70, originY: 0.7, spread: 70, fanfare: () => sound.playFinishLine(true) });
            else sound.playFinishLine(true);
          } else {
            sound.playFinishLine(false);
          }
          if (decisive === 0 && b.finishOrder === target) ctl.lock(b.participant.id);
          ctl.arrive(ts, b, sim.balls);
          if (ctl.is('photo') && !L.photoId) L.photoId = b.participant.id;
        }
      }

      if (!ctl.is('photo')) {
        if (ts - L.lastUi > 120 || sim.isFinished) {
          L.lastUi = ts;
          pushUi(sim.ranking(), ts);
        }
        if (sim.isFinished) finishRound();
      }
    }

    // ---- camera ----
    const s0 = Math.min(surf.fw / (WORLD_W + 2 * (wide ? WALL_WIDE : WALL_PHONE)), surf.fh / MIN_VIEW_H);
    const fullH = surf.fh / s0;
    const active = sim.balls.filter((b) => !b.finished);
    // while the photo is checked the one on it stays in front: the next leader would tell who got there first
    const leader =
      sim.balls.find((b) => b.participant.id === L.photoId) ??
      active.reduce<Ball | undefined>((a, b) => (a && a.y >= b.y ? a : b), undefined);
    const leaderY = leader ? leader.y : sim.finishY + 60;
    const climaxOn = ctl.is('build') || ctl.is('photo');
    const crew = ctl.crew;
    const photoId = L.photoId;
    let wantZoom = 1;
    let focusY: number;
    let focusX = WORLD_W / 2;
    let leaderOff = false;
    if (climaxOn) {
      const crewBalls = sim.balls.filter((b) => crew.includes(b.participant.id));
      const ys = crewBalls.map((b) => (b.participant.id === photoId ? b.y : b.finished ? sim.finishY : b.y));
      const xs = crewBalls.map((b) => b.x);
      const top = Math.min(...ys);
      const bottom = Math.max(...ys);
      const span = bottom - top + 140;
      if (span <= fullH * 0.9) {
        wantZoom = Math.min(reduce ? 1.3 : CLIMAX_ZOOM, Math.max(1, (fullH * 0.9) / span));
        focusY = (top + bottom) / 2;
        focusX = (Math.min(...xs) + Math.max(...xs)) / 2;
      } else {
        // too far apart: stay on the front contender at the line
        wantZoom = reduce ? 1.2 : 1.4;
        focusY = bottom;
        focusX = xs[ys.indexOf(bottom)] ?? WORLD_W / 2;
      }
    } else {
      const dangerBall = ctl.lockedIds.length ? undefined : active.find((b) => L.lastDanger.includes(b.participant.id));
      if (!dangerBall) focusY = leaderY - fullH * 0.05;
      else if (leaderY - dangerBall.y <= fullH * 0.7) focusY = (leaderY + dangerBall.y) / 2;
      else {
        // keep it in view, off centre toward where the others are
        const others = active.reduce((sum, b) => sum + b.y - dangerBall.y, 0) / active.length;
        focusY = dangerBall.y + fullH * 0.24 * Math.max(-1, Math.min(1, (others / fullH) * 2));
        leaderOff = true;
      }
      // the ball followed has the view to itself: come closer
      const subject = dangerBall ?? leader;
      const alone = subject && active.every((b) => b === subject || Math.abs(b.y - subject.y) > fullH * 0.6);
      if (n > 1 && subject && alone && subject.y > 100 && sim.finishY - subject.y > 60) {
        wantZoom = reduce ? 1.15 : ALONE_ZOOM;
        focusX = subject.x;
      }
    }
    const k = Math.min(1, dt * 3.5 || 1);
    L.zoom += (wantZoom - L.zoom) * k;
    const S = s0 * L.zoom;
    const walls: [number, number] = [(surf.fx + surf.fw / 2) / s0 - WORLD_W / 2, surf.fw / s0 / 2 - WORLD_W / 2];
    const halfW = surf.fw / S / 2;
    const halfH = surf.fh / S / 2;
    const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
    const wantY = clamp(focusY, TOP - 8 + halfH, bottomOf(sim) - halfH);
    if (L.camY < -1e8) L.camY = wantY;
    // quicker the further its subject gets away
    const rate = 5 + 11 * Math.min(1, Math.abs(wantY - L.camY) / halfH);
    L.camY += (wantY - L.camY) * Math.min(1, dt * rate || 1);
    L.camX = clamp(L.camX + (focusX - L.camX) * k, halfW - walls[1], WORLD_W + walls[1] - halfW);

    if (startedRef.current) scene.gate = Math.max(0, scene.gate - dt * 4);
    scene.dim += ((climaxOn ? 1 : 0) - scene.dim) * Math.min(1, dt * 5);
    const opts: DrawOpts = {
      ts,
      danger: new Set(ctl.is('photo') ? [] : ctl.lockedIds.length ? ctl.lockedIds : L.lastDanger),
      focus: new Set(climaxOn ? crew : []),
      photoId,
      // the crown is for first place: nobody's once it is taken
      leaderId: (active.length === n && leader?.participant.id) || '',
      bet: [target, target + betCount - 1],
      walls,
      tagPx: surf.tagPx,
      sign: meta.name,
    };
    const cam = { S, x: L.camX - (surf.fx + surf.fw / 2) / S, y: L.camY - (surf.fy + surf.fh / 2) / S };
    L.redraw = () => drawScene(surf.ctx, scene, sim, cam, surf.w, surf.h, opts);
    L.redraw();

    // ---- the leader's camera: always on beside the standings, on a phone only while the leader is out of view ----
    if (leaderOff !== L.pipShown) {
      L.pipShown = leaderOff;
      setPipOn(leaderOff);
    }
    const pip = pipSurfRef.current;
    if (pip && pip.w > 0 && (wide || L.pipShown)) {
      const ps = pip.w / PIP_VIEW_W;
      const pvh = pip.h / ps;
      const leaderId = leader?.participant.id ?? '';
      if (leaderId !== L.pipLeader) {
        L.pipLeader = leaderId;
        L.pipLag = clamp(L.pipY - leaderY, -pvh, pvh);
      }
      L.pipLag *= 1 - Math.min(1, dt * 8);
      L.pipY = leaderY + L.pipLag;
      const px = clamp((leader?.x ?? WORLD_W / 2) - PIP_VIEW_W / 2, -12, WORLD_W + 12 - PIP_VIEW_W);
      const y = Math.min(bottomOf(sim) - pvh, L.pipY - pvh * 0.55);
      drawScene(pip.ctx, scene, sim, { S: ps, x: px, y }, pip.w, pip.h, { ...opts, walls: [20, 20], tagPx: 0 });
    }
  }, true);

  const holders = locked ? lockedIds : dangerIds;
  const dangerName = holders
    .map((id) => byId.get(id)?.name)
    .filter(Boolean)
    .join('·');
  const sealed = stage === 'photo';
  const payKey = sealed ? '' : holders.join();
  const ended = arrived === n;

  // the characters are heavy to render: the standings only change with the order, the arrivals and who pays
  const rows = useMemo(() => {
    const pay = new Set(payKey.split(','));
    return order.map((id, i): StageRow => {
      const ball = sim.balls.find((b) => b.participant.id === id)!;
      // by the arrivals shown so far: the engine already has the one whose photo is being checked
      const home = ball.finished && ball.finishOrder! <= arrived;
      let tone: StageTone = home ? 'safe' : 'idle';
      if (pay.has(id)) tone = 'pay';
      // the photo is still being checked: the bet ranks are open
      else if (sealed && i + 1 >= target && i + 1 < target + betCount) tone = 'turn';
      return {
        participant: ball.participant,
        rank: i + 1,
        tone,
        status: home ? (
          `${ball.finishTime?.toFixed(1)}s`
        ) : (
          <span className="block w-10 lg:w-14 h-2 rounded-full bg-white/20 overflow-hidden" aria-hidden>
            <span
              ref={(el) => {
                if (el) barEls.set(id, el);
                else barEls.delete(id);
              }}
              className="block h-full origin-left bg-amber-300"
              style={{ transform: `scaleX(${Math.min(1, Math.max(0, ball.y / sim.finishY))})` }}
            />
          </span>
        ),
      };
    });
    // `arrived` brings the arrival times in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, arrived, payKey, sealed, sim, barEls]);

  const leaderCam = (
    <>
      <canvas ref={pipRef} className="block w-full h-full" />
      <span className="absolute left-1.5 top-1.5 flex items-center gap-1 px-1.5 rounded-md bg-amber-400 text-amber-950 text-xs font-black">
        <Video className="w-4 h-4" aria-hidden />
        선두 캠
      </span>
    </>
  );
  const board = useMemo(
    () => (
      <StageBoard
        rows={rows}
        note={
          wide && (
            <div
              className="relative overflow-hidden"
              style={{
                height: 'calc(var(--su) * 116)',
                margin: 'calc(var(--su) * -10) calc(var(--su) * -14)',
                borderRadius: 'calc(var(--su) * 13)',
              }}
              aria-hidden
            >
              {leaderCam}
            </div>
          )
        }
      />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, wide],
  );

  return (
    <GameShell
      game={meta}
      mood={ended && !sealed ? 'win' : sealed ? 'final' : stage === 'build' ? 'tense' : 'calm'}
      count={count}
      goText={`${meta.startLabel}!`}
      elapsed={elapsed}
      remaining={{ left: arrived, total: n, label: '도착' }}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        stage === 'build' && (
          <span className="stage-chip" data-tone="final">
            슬로모션
          </span>
        )
      }
      danger={
        dangerName && started && !sealed ? (
          <DangerPill
            locked={locked}
            label={locked ? '당첨 확정:' : `${groupWord(target, betCount, n)} 위험:`}
            name={dangerName}
          />
        ) : null
      }
    >
      {!artReady && <BallArtSource participants={participants} art={art} onDone={onArtDone} />}
      <StageLayout phoneHeight="min(118vw, 58dvh)" board={board}>
        <div ref={fieldRef} className="absolute inset-0">
          <div ref={bleedRef} className="absolute">
            <canvas ref={canvasRef} className="block w-full h-full" aria-label="구슬 낙하 코스" role="img" />
            {/* shade under the HUD */}
            <div className="absolute inset-x-0 top-0 h-20 lg:h-28 bg-linear-to-b from-slate-950/80 to-transparent" />
            <PhotoFlash fireKey={climax.flashKey} />
          </div>
          {!wide && (
            <div
              className={`absolute left-0 bottom-2 w-[30%] aspect-[4/3] rounded-xl border-2 border-amber-300 overflow-hidden transition-opacity duration-300 ${
                pipOn ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
              aria-hidden
            >
              {leaderCam}
            </div>
          )}
          {sealed && <PhotoFrame />}
          {climax.caption && <ClimaxCaption info={climax.caption} className="top-2" />}
        </div>
      </StageLayout>
    </GameShell>
  );
};
