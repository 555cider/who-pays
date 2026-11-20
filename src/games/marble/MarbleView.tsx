import React, { useEffect, useRef, useState } from 'react';
import { Video } from 'lucide-react';
import { GameViewProps, Participant } from '../../types';
import { BALL_R, Ball, MarbleSimulation, WORLD_W } from './engine';
import { meta } from './meta';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { resolveTargetRank } from '../../utils/rank';
import { rankWord } from '../../data/betItems';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { colorOf, emojiOf } from '../../data/roster';
import { ClimaxCaption, PhotoFlash, PhotoFrame, useArrivalClimax } from '../shared/climax';

const ballColor = (p: Participant) => {
  const c = colorOf(p);
  return { fill: c.soft, stroke: c.solid };
};

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
/** World units above the finish line where the deciding build-up starts (the last funnel) */
const BUILD_ZONE = 330;
/** Max camera zoom on the contenders */
const CLIMAX_ZOOM = 1.75;

interface LiveRow {
  id: string;
  name: string;
  emoji: string;
  finished: boolean;
  order?: number;
  time?: number;
  depth: number; // 0..1
}

interface Cam {
  /** screen px per world unit */
  S: number;
  x: number;
  y: number;
}

interface DrawOpts {
  dangerId: string;
  /** Contenders in the deciding moment: ringed, everyone else dimmed */
  focus: Set<string>;
  /** Ball drawn where it crossed (not in the tray) while the photo is checked */
  photoId: string;
  minimap: boolean;
}

/** Canvas contexts and their CSS sizes, kept up to date by a ResizeObserver */
interface Surfaces {
  ctx: CanvasRenderingContext2D;
  pctx: CanvasRenderingContext2D;
  cw: number;
  ch: number;
  pw: number;
  ph: number;
}

export const MarbleView: React.FC<GameViewProps> = ({ participants, targetRank, onFinish, onCancel }) => {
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

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pipRef = useRef<HTMLCanvasElement>(null);
  const surfRef = useRef<Surfaces | null>(null);
  const [rows, setRows] = useState<LiveRow[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [dangerId, setDangerId] = useState('');
  const [pipOn, setPipOn] = useState(false);

  const climax = useArrivalClimax<Ball>({
    n: sim.balls.length,
    target,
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
  const lockedId = climax.lockedId;

  // per-frame state of the loop below (camera, sounds, the corner camera)
  const loop = useRef({
    reduce: prefersReducedMotion(),
    camY: 0,
    camX: 0,
    zoom: 1,
    lastUi: 0,
    lastPluck: 0,
    lastDanger: '',
    lastDangerSound: 0,
    done: false,
    pipShown: false,
    pipCamY: 0,
    /** The deciding ball, drawn where it crossed while the photo is checked */
    photoId: '',
    kicks: [] as { x: number; y: number; t: number }[],
  });

  const pushUi = (ranking: Ball[]) => {
    setElapsed(sim.elapsed);
    setRows(
      ranking.map((b) => ({
        id: b.participant.id,
        name: b.participant.name,
        emoji: emojiOf(b.participant),
        finished: b.finished,
        order: b.finishOrder,
        time: b.finishTime,
        depth: Math.min(1, Math.max(0, b.y / sim.finishY)),
      })),
    );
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
    const pip = pipRef.current!;
    const wrap = wrapRef.current!;
    const surf: Surfaces = { ctx: canvas.getContext('2d')!, pctx: pip.getContext('2d')!, cw: 0, ch: 0, pw: 0, ph: 0 };
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      surf.cw = wrap.clientWidth;
      surf.ch = wrap.clientHeight;
      canvas.width = Math.round(surf.cw * dpr);
      canvas.height = Math.round(surf.ch * dpr);
      canvas.style.width = `${surf.cw}px`;
      canvas.style.height = `${surf.ch}px`;
      surf.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      surf.pw = pip.clientWidth;
      surf.ph = pip.clientHeight;
      pip.width = Math.round(surf.pw * dpr);
      pip.height = Math.round(surf.ph * dpr);
      surf.pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    surfRef.current = surf;
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    ro.observe(pip);
    pushUi(sim.ranking());
    return () => {
      ro.disconnect();
      surfRef.current = null;
    };
    // sim is fixed for the lifetime of this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draws every frame (also before the start); the course only moves once started
  useGameLoop((dt, ts) => {
    const surf = surfRef.current;
    if (!surf) return;
    const { ctx, pctx, cw, ch, pw, ph } = surf;
    const L = loop.current;
    const { reduce, kicks } = L;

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
        if (ev.bumperHits > 0 && ts - L.lastPluck > 70) {
          L.lastPluck = ts;
          sound.playPluck(0.4 + Math.random() * 0.6);
        }
        for (const b of ev.kicked) kicks.push({ x: b.x, y: b.y, t: ts });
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
        const ranking = sim.ranking();
        const danger = ranking[target - 1]?.participant.id ?? '';
        if (!ctl.lockedId && danger !== L.lastDanger) {
          if (L.lastDanger && sim.elapsed > 2 && ts - L.lastDangerSound > 600 && ctl.is('none')) {
            L.lastDangerSound = ts;
            sound.playDangerSwap();
          }
          L.lastDanger = danger;
          setDangerId(danger);
        }
        if (ts - L.lastUi > 120 || sim.isFinished) {
          L.lastUi = ts;
          pushUi(ranking);
        }
        if (sim.isFinished) finishRound();
      }
    }

    // ---- camera ----
    const s0 = cw / WORLD_W;
    const active = sim.balls.filter((b) => !b.finished);
    const leaderY = active.length > 0 ? Math.max(...active.map((b) => b.y)) : sim.finishY + 60;
    const climaxOn = ctl.is('build') || ctl.is('photo');
    const crew = ctl.crew;
    const photoId = L.photoId;
    let wantZoom = 1;
    let focusY: number;
    let focusX = WORLD_W / 2;
    let pipWanted = false;
    let pipTargetY = 0;
    if (climaxOn) {
      const crewBalls = sim.balls.filter((b) => crew.includes(b.participant.id));
      const ys = crewBalls.map((b) => (b.participant.id === photoId ? b.y : b.finished ? sim.finishY : b.y));
      const xs = crewBalls.map((b) => b.x);
      const top = Math.min(...ys);
      const bottom = Math.max(...ys);
      const fullH = ch / s0;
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
      const viewH0 = ch / s0;
      const dangerBall = ctl.lockedId ? undefined : active.find((b) => b.participant.id === L.lastDanger);
      if (!dangerBall) focusY = leaderY - viewH0 * 0.05;
      else if (leaderY - dangerBall.y <= viewH0 * 0.7) focusY = (leaderY + dangerBall.y) / 2;
      else {
        focusY = dangerBall.y;
        // the leader is off screen: show it in the corner camera
        pipWanted = true;
        pipTargetY = leaderY;
      }
    }
    const k = Math.min(1, dt * 3.5 || 1);
    L.zoom += (wantZoom - L.zoom) * k;
    const S = s0 * L.zoom;
    const viewW = WORLD_W / L.zoom;
    const viewH = ch / S;
    const maxCam = sim.finishY + 90 - viewH;
    const targetCamY = Math.max(0, Math.min(Math.max(0, maxCam), focusY - viewH * 0.5));
    const targetCamX = Math.max(0, Math.min(WORLD_W - viewW, focusX - viewW / 2));
    L.camY += (targetCamY - L.camY) * Math.min(1, dt * 4 || 1);
    L.camX += (targetCamX - L.camX) * k;
    L.camX = Math.max(0, Math.min(WORLD_W - viewW, L.camX));

    const focus = new Set(climaxOn ? crew : []);
    const shownDanger = ctl.is('photo') ? '' : ctl.lockedId || L.lastDanger;
    draw(
      ctx,
      sim,
      { S, x: L.camX, y: L.camY },
      cw,
      ch,
      ts,
      { dangerId: shownDanger, focus, photoId, minimap: true },
      kicks,
    );

    if (pipWanted !== L.pipShown) {
      L.pipShown = pipWanted;
      setPipOn(pipWanted);
      L.pipCamY = pipTargetY;
    }
    if (L.pipShown && pw > 0) {
      const ps = pw / WORLD_W;
      const pvh = ph / ps;
      L.pipCamY +=
        (Math.max(0, Math.min(sim.finishY + 90 - pvh, pipTargetY - pvh * 0.5)) - L.pipCamY) * Math.min(1, dt * 4 || 1);
      draw(
        pctx,
        sim,
        { S: ps, x: 0, y: L.pipCamY },
        pw,
        ph,
        ts,
        { dangerId: shownDanger, focus, photoId, minimap: false },
        [],
      );
    }
  }, true);

  const finishedCount = rows.filter((r) => r.finished).length;
  const dangerName = byId.get(lockedId || dangerId)?.name;
  const sealed = stage === 'photo';

  return (
    <GameShell
      game={meta}
      count={count}
      goText={`${meta.startLabel}!`}
      elapsed={elapsed}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        <>
          <span className="text-xs font-semibold text-slate-500">
            도착 <span className="text-emerald-600 font-extrabold">{finishedCount}</span> / {n}명
          </span>
          {stage === 'build' && (
            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-amber-300 text-[10px] sm:text-xs font-black">
              슬로모션
            </span>
          )}
        </>
      }
      danger={
        dangerName && started && !sealed ? (
          <DangerPill
            locked={!!lockedId}
            label={lockedId ? '당첨 확정:' : `${rankWord(target, n)} 위험:`}
            name={dangerName}
          />
        ) : null
      }
    >
      <div className="flex flex-col md:flex-row md:justify-center md:items-start gap-3 flex-1">
        <div
          ref={wrapRef}
          className="relative mx-auto md:mx-0 w-full h-[60dvh] min-h-[360px] md:min-h-[420px] md:h-[calc(100dvh-10.5rem)] md:w-[min(100%,calc((100dvh-10.5rem)*1.15))] md:max-w-[820px] md:shrink rounded-3xl border-2 border-indigo-300 bg-indigo-950 overflow-hidden shadow-inner"
        >
          <canvas ref={canvasRef} className="block" aria-label="구슬 낙하 코스" role="img" />
          {/* corner camera on the leader when the main view stays with the bet-danger ball */}
          <div
            className={`absolute left-2 top-2 w-[32%] max-w-[230px] aspect-[4/3] rounded-xl border-2 border-amber-300 bg-indigo-950 overflow-hidden shadow-lg transition-opacity duration-300 ${
              pipOn ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
            aria-hidden={!pipOn}
          >
            <canvas ref={pipRef} className="block w-full h-full" />
            <span className="absolute left-1 top-1 flex items-center gap-1 px-1.5 rounded bg-amber-400 text-amber-950 text-[10px] sm:text-xs font-black">
              <Video className="w-3 h-3" aria-hidden />
              선두 캠
            </span>
          </div>
          {stage === 'photo' && <PhotoFrame />}
          <PhotoFlash fireKey={climax.flashKey} />
          {climax.caption && <ClimaxCaption info={climax.caption} className="top-3 sm:top-4" />}
        </div>

        <ol className="md:w-64 lg:w-72 shrink-0 bg-white/95 rounded-2xl border border-amber-200 p-2 grid grid-cols-2 md:grid-cols-1 gap-1 content-start">
          {rows.map((r, i) => {
            const rank = i + 1;
            const isDanger = !sealed && r.id === (lockedId || dangerId);
            return (
              <li
                key={r.id}
                className={`flex items-center gap-2 px-2 py-1.5 lg:py-2 rounded-xl text-xs lg:text-sm transition-colors ${
                  isDanger ? 'bg-rose-100 ring-1 ring-rose-400' : r.finished ? 'bg-emerald-50' : 'bg-slate-50'
                }`}
              >
                <span className="w-5 text-center font-black text-slate-600 tabular-nums">{rank}</span>
                <span aria-hidden>{r.emoji}</span>
                <span className="font-bold text-slate-800 truncate flex-1">{r.name}</span>
                {r.finished ? (
                  <span className="font-mono text-[11px] lg:text-xs text-emerald-700 tabular-nums">
                    {r.time?.toFixed(1)}s
                  </span>
                ) : (
                  <span className="w-10 h-1.5 rounded-full bg-slate-200 overflow-hidden" aria-hidden>
                    <span className="block h-full bg-indigo-400" style={{ width: `${r.depth * 100}%` }} />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </GameShell>
  );
};

function draw(
  ctx: CanvasRenderingContext2D,
  sim: MarbleSimulation,
  cam: Cam,
  cw: number,
  ch: number,
  ts: number,
  opts: DrawOpts,
  kicks: { x: number; y: number; t: number }[],
) {
  const { S } = cam;
  const { dangerId, focus, photoId } = opts;
  ctx.clearRect(0, 0, cw, ch);
  const g = ctx.createLinearGradient(0, 0, 0, ch);
  g.addColorStop(0, '#1E1B4B');
  g.addColorStop(1, '#312E81');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cw, ch);

  ctx.save();
  ctx.scale(S, S);
  ctx.translate(-cam.x, -cam.y);
  const viewTop = cam.y - 40;
  const viewBottom = cam.y + ch / S + 40;
  /** World size for a label that stays readable on small screens */
  const px = (screen: number, min: number) => Math.max(min, screen * S) / S;

  sim.sections.forEach((sec, i) => {
    if (sec.y1 < viewTop || sec.y0 > viewBottom) return;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0)';
    ctx.fillRect(0, sec.y0, WORLD_W, sec.y1 - sec.y0);
  });

  for (const p of sim.pegs) {
    if (p.y < viewTop || p.y > viewBottom) continue;
    if (p.bumper) {
      const glow = Math.max(0, 1 - p.glow / 0.35);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + glow * 5, 0, Math.PI * 2);
      ctx.fillStyle = glow > 0 ? `rgba(251,191,36,${0.35 + glow * 0.6})` : '#F472B6';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FDE68A';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = '#A5B4FC';
      ctx.fill();
    }
  }

  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#38BDF8';
  for (const w of sim.walls) {
    if (Math.max(w.y1, w.y2) < viewTop || Math.min(w.y1, w.y2) > viewBottom) continue;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
  }

  ctx.strokeStyle = '#34D399';
  for (const sp of sim.spinners) {
    if (sp.cy < viewTop - sp.len || sp.cy > viewBottom + sp.len) continue;
    const dx = (Math.cos(sp.angle) * sp.len) / 2;
    const dy = (Math.sin(sp.angle) * sp.len) / 2;
    ctx.beginPath();
    ctx.moveTo(sp.cx - dx, sp.cy - dy);
    ctx.lineTo(sp.cx + dx, sp.cy + dy);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sp.cx, sp.cy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#ECFDF5';
    ctx.fill();
  }

  // finish line
  const fy = sim.finishY;
  for (let x = 0; x < WORLD_W; x += 12) {
    ctx.fillStyle = (x / 12) % 2 === 0 ? '#F8FAFC' : '#0F172A';
    ctx.fillRect(x, fy, 12, 6);
    ctx.fillStyle = (x / 12) % 2 === 0 ? '#0F172A' : '#F8FAFC';
    ctx.fillRect(x, fy + 6, 12, 6);
  }
  ctx.fillStyle = '#FDE68A';
  ctx.font = `bold ${px(14, 12)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('FINISH', WORLD_W / 2, fy - 8);

  for (let i = kicks.length - 1; i >= 0; i--) {
    const k = kicks[i];
    const age = (ts - k.t) / 500;
    if (age > 1) {
      kicks.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = 1 - age;
    ctx.font = `18px ${EMOJI_FONT}`;
    ctx.fillText('💨', k.x, k.y + 6 - age * 20);
    ctx.globalAlpha = 1;
  }

  // balls (finished ones sit in the tray under the finish line)
  const n = sim.balls.length;
  const traySpacing = Math.min(BALL_R * 2 + 6, (WORLD_W - 30) / Math.max(1, n));
  const leader = sim.ranking()[0];
  const labelPx = px(10, 11);
  const climax = focus.size > 0;
  // contenders last so they draw on top
  const ordered = climax
    ? [...sim.balls].sort((a, b) => Number(focus.has(a.participant.id)) - Number(focus.has(b.participant.id)))
    : sim.balls;
  for (const b of ordered) {
    const id = b.participant.id;
    let x = b.x;
    let y = b.y;
    if (b.finished && b.finishOrder && id !== photoId && !(photoId && focus.has(id))) {
      x = 15 + traySpacing * (b.finishOrder - 0.5);
      y = fy + 44;
    }
    if (y < viewTop || y > viewBottom) continue;
    const col = ballColor(b.participant);
    const isFocus = focus.has(id);
    const isDanger = id === dangerId;
    const isLeader = leader && b === leader && !b.finished;
    ctx.globalAlpha = climax && !isFocus ? 0.3 : 1;

    if (!b.finished && b.trail.length > 1) {
      ctx.strokeStyle = `${col.stroke}55`;
      ctx.lineWidth = BALL_R * 1.2;
      ctx.beginPath();
      ctx.moveTo(b.trail[0].x, b.trail[0].y);
      for (const t of b.trail) ctx.lineTo(t.x, t.y);
      ctx.stroke();
    }

    if (isFocus) {
      const pulse = 6 + Math.sin(ts / 110) * 2.5;
      ctx.beginPath();
      ctx.arc(x, y, BALL_R + pulse, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(251,191,36,0.4)';
      ctx.fill();
    } else if (isDanger) {
      const pulse = 4 + Math.sin(ts / 90) * 2;
      ctx.beginPath();
      ctx.arc(x, y, BALL_R + pulse, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(244,63,94,0.35)';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(x, y, BALL_R, 0, Math.PI * 2);
    ctx.fillStyle = col.fill;
    ctx.fill();
    ctx.lineWidth = isFocus ? 3.5 : isDanger ? 3.5 : isLeader ? 3 : 2;
    ctx.strokeStyle = isFocus ? '#FBBF24' : isDanger ? '#F43F5E' : isLeader ? '#FBBF24' : col.stroke;
    ctx.stroke();

    ctx.font = `15px ${EMOJI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emojiOf(b.participant), x, y + 1);
    ctx.textBaseline = 'alphabetic';

    if (!b.finished || id === photoId || (photoId && focus.has(id))) {
      const label = isFocus
        ? b.participant.name
        : isLeader
          ? `👑 ${b.participant.name}`
          : isDanger
            ? `💸 ${b.participant.name}`
            : b.participant.name;
      ctx.font = `bold ${labelPx}px Pretendard Variable, sans-serif`;
      const w = ctx.measureText(label).width + labelPx * 0.8;
      const hgt = labelPx * 1.4;
      ctx.fillStyle = isFocus ? '#F59E0B' : isDanger ? '#E11D48' : isLeader ? '#F59E0B' : 'rgba(15,23,42,0.75)';
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - BALL_R - hgt - 3, w, hgt, 4);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, x, y - BALL_R - 3 - hgt * 0.28);
    } else {
      ctx.font = `bold ${labelPx}px sans-serif`;
      ctx.fillStyle = isDanger ? '#FDA4AF' : '#E2E8F0';
      if (!photoId) ctx.fillText(String(b.finishOrder), x, y + BALL_R + labelPx + 2);
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (!opts.minimap) return;
  // minimap: whole course depth on the right edge
  const mx = cw - 10;
  const my0 = 12;
  const my1 = ch - 12;
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(mx - 1.5, my0, 3, my1 - my0);
  const viewStart = my0 + (cam.y / (sim.finishY + 90)) * (my1 - my0);
  const viewLen = (ch / S / (sim.finishY + 90)) * (my1 - my0);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(mx - 5, viewStart, 10, viewLen);
  for (const b of sim.balls) {
    const yy = my0 + Math.min(1, b.y / sim.finishY) * (my1 - my0);
    ctx.beginPath();
    ctx.arc(mx, b.finished ? my1 : yy, b.participant.id === dangerId ? 4 : 3, 0, Math.PI * 2);
    ctx.fillStyle = b.participant.id === dangerId ? '#F43F5E' : ballColor(b.participant).stroke;
    ctx.fill();
  }
}
