import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Flag, Trophy } from 'lucide-react';
import { GameViewProps, Participant } from '../../types';
import type { DynamicRunner, RaceRunnerState } from './engine';
import { LiveRaceSimulation } from './engine';
import { meta } from './meta';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { setBgmFinal, startBgm, stopBgm } from '../../utils/bgm';
import { resolveTargetRank } from '../../utils/rank';
import { groupWord } from '../../data/betItems';
import { colorOf, type Mood } from '../../data/roster';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { StageCall, StageLayout } from '../stage/Stage';
import { celebrate, useElementSize, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { ClimaxCaption, PhotoFlash, PhotoFrame, useArrivalClimax } from '../shared/climax';
import { GateBanner, Scenery, Streaks, type MovingLayer } from './Scenery';
import { layTrack, xAt, type Track } from './track';
import './race.css';

/** Progress (%) of the front contender that starts the slow-motion build-up */
const SLOWMO_AT = 84;
/** Progress (%) of the leader that starts the music's 마지막 구간 */
const MUSIC_FINAL_AT = 65;
/** MemberCharacter size="lg" box (px); the sprite is scaled from it to the lane's size */
const SPRITE_BASE = 80;
/** A paving seam crosses the track every this many %, drawn by this many elements */
const SEAM_EVERY = 6;
const SEAMS = 11;
/** How fast the camera catches up with the pack, its zoom with the spread, and the push-in of the climax (per second) */
const CAM_RATE = 3.4;
const PX_RATE = 2.2;
const ZOOM_RATE = 2.4;
/** The camera's push-in while the bet rank is being decided */
const CLIMAX_ZOOM = 1.16;
/** A runner past the line runs on to its resting spot at this rate (per second) */
const RUNOUT_RATE = 2.6;
/** Nose of the character right of its centre, as a share of its size: that is what crosses the line */
const NOSE = 0.3;

/** Finished runners first in arrival order, then by progress */
const liveOrder = (a: DynamicRunner, b: DynamicRunner) => {
  if (a.finished && b.finished) return (a.finishOrder ?? 0) - (b.finishOrder ?? 0);
  if (a.finished) return -1;
  if (b.finished) return 1;
  return b.progress - a.progress;
};

export const RaceView: React.FC<GameViewProps> = ({ participants, targetRank, targetCount, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const onFinishRef = useLatest(onFinish);
  const { byId, nameOf } = usePlayers(participants);

  const simRef = useRef<LiveRaceSimulation | null>(null);
  if (!simRef.current) simRef.current = new LiveRaceSimulation(participants);
  const [runnerStates, setRunnerStates] = useState<RaceRunnerState[]>(() => simRef.current!.getStates(''));
  const [elapsedTime, setElapsedTime] = useState<number>(0);
  const [finished, setFinished] = useState(false);

  // Bet danger zone: who currently sit at the target ranks, and who ended up there
  const [dangerIds, setDangerIds] = useState<string[]>([]);
  const [dangerAlert, setDangerAlert] = useState<{ key: number; escaped: string; caught: string } | null>(null);

  const n = participants.length;
  const target = resolveTargetRank(targetRank, n);
  const betCount = Math.max(1, Math.min(targetCount, n - target + 1));
  const inBet = (rank: number | undefined) => rank !== undefined && rank >= target && rank < target + betCount;

  // Climax: build-up (slow motion) → photo finish freeze → verdict
  const climax = useArrivalClimax<DynamicRunner>({
    n,
    target,
    count: betCount,
    idOf: (r) => r.participant.id,
    nameOf: (r) => r.participant.name,
    isFinished: (r) => r.finished,
    orderOf: (r) => r.finishOrder,
    aheadOf: (r) => r.progress,
    isNear: (front) => front.progress >= SLOWMO_AT,
    isClose: (up) => 100 - up.progress < 1.6,
    slowScale: { normal: 0.3, reduced: 0.45 },
    lerpRate: 7,
    snapOnVerdict: true,
    photoSub: '결승선 통과 순서 확인 중',
  });
  const { ctl } = climax;
  const lockedIds = climax.lockedIds;
  const targetLocked = lockedIds.length > 0;

  // ---- the stage: the track is laid over all of it, the play area only holds the calls ----
  const fieldRef = useRef<HTMLDivElement>(null);
  const field = useElementSize(fieldRef, { w: 1152, h: 560 });
  const [track, setTrack] = useState<Track | null>(null);
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const trackRef = useLatest(track);
  useLayoutEffect(() => {
    const stageEl = fieldRef.current?.closest('.game-stage');
    if (!stageEl || !field.w || !field.h) return;
    const measure = () => {
      const s = stageEl.getBoundingClientRect();
      const f = fieldRef.current!.getBoundingClientRect();
      const at = { x: f.left - s.left, y: f.top - s.top };
      setOrigin(at);
      setTrack(layTrack({ w: s.width, h: s.height }, { ...at, w: f.width, h: f.height }, n));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stageEl);
    return () => ro.disconnect();
  }, [n, field.w, field.h]);

  const reduce = useMemo(prefersReducedMotion, []);
  /** The strip of the whole course under the track: dot size, left end and length of the run */
  const dot = track ? Math.max(12, 17 * track.u) : 0;
  const courseX = track && track.w >= 1024 ? field.w * 0.16 : 8;
  const courseW = Math.max(0, field.w - 2 * courseX - dot * 2.6);

  const layers = useRef(new Map<string, MovingLayer>());
  const sceneRef = useRef<HTMLDivElement>(null);
  const runnerEls = useRef(new Map<string, HTMLDivElement>()).current;
  const tagEls = useRef(new Map<string, HTMLDivElement>()).current;
  const dotEls = useRef(new Map<string, HTMLDivElement>()).current;
  const seamEls = useRef<(HTMLDivElement | null)[]>([]);
  const startEl = useRef<HTMLDivElement>(null);
  const lineEl = useRef<HTMLDivElement>(null);
  const legFarEl = useRef<HTMLDivElement>(null);
  const legNearEl = useRef<HTMLDivElement>(null);
  const bannerEl = useRef<HTMLDivElement>(null);

  /** Camera: progress at the middle of the screen, px per %, push-in, distance slid so far */
  const cam = useRef({ at: 4, px: 0, zoom: 1, focusY: 0, ran: 0, lead: 0, runout: new Map<string, number>() });

  const loop = useRef({
    prevLeader: '',
    prevDanger: [] as string[],
    lastDangerSound: 0,
    firstFinished: false,
    finishing: false,
    musicFinal: false,
    lastUi: 0,
    shown: '',
  });

  // the starting whistle goes with GO; the music once the runners set off
  useEffect(() => {
    if (count === 0) sound.playWhistle();
    if (count === -1) startBgm('race');
  }, [count]);
  // The photo-finish freeze is silent; leaving the screen (경기 중단 too) ends the music
  useEffect(() => {
    if (climax.stage === 'photo') stopBgm();
  }, [climax.stage]);
  useEffect(() => () => stopBgm(), []);

  useEffect(() => {
    if (dangerAlert) later(() => setDangerAlert((a) => (a === dangerAlert ? null : a)), 1000);
    // `later` only collects timers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dangerAlert]);

  // the verdict replaces any 역전 alert still on screen
  useEffect(() => {
    if (climax.stage === 'verdict') setDangerAlert(null);
  }, [climax.stage]);

  /** Draw the frame: `dt` real seconds for the camera, `simDt` race seconds for the run-out past the line */
  const draw = (dt: number, simDt: number) => {
    const k = trackRef.current;
    if (!k) return;
    const c = cam.current;
    const runners = simRef.current!.runners;
    const frozen = ctl.is('photo');
    const duel = ctl.is('build') || frozen;
    const first = c.px === 0;
    const ease = (rate: number) => (first ? 1 : 1 - Math.exp(-rate * dt));

    // ---- camera: the pack in view, the last one always, the finish line at rest right of the middle ----
    let lo = 100;
    let hi = 0;
    for (const r of runners) {
      lo = Math.min(lo, r.progress);
      hi = Math.max(hi, r.progress);
    }
    const size = k.lanes[k.lanes.length - 1].size;
    const inset = k.left + k.tagRoom + size * 0.8;
    const room = k.right - size * 0.5 - inset;
    const mid = (lo + hi) / 2;
    const lineX = lo >= 100 ? k.endX : k.finishX;
    const camAtLine = (px: number) => 100 - (lineX - k.eye) / px;
    if (!frozen || first) {
      // the camera trails a running pack, so it aims ahead of the middle and the pack settles there
      const aim = (px: number) => Math.min(mid + (room * 0.14) / px, camAtLine(px));
      let px = Math.min(k.maxPx, room / Math.max(1, hi - lo + 1));
      if (aim(px) >= camAtLine(px)) px = Math.min(px, (k.finishX - inset) / Math.max(1, 100 - lo));
      c.px += (px - c.px) * ease(PX_RATE);
      const was = c.at;
      c.at += (aim(c.px) - c.at) * ease(CAM_RATE);
      // never ahead of the last one, never behind the leader
      c.at = Math.max(c.at, Math.min(hi, 100) - (k.right - size * 0.5 - k.eye) / c.px);
      c.at = Math.min(c.at, lo + (k.eye - inset) / c.px);
      if (!first) {
        c.ran += (c.at - was) * c.px;
        c.lead = dt > 0 ? ((c.at - was) * c.px) / dt / k.w : c.lead;
      }
      let y = 0;
      let seen = 0;
      runners.forEach((r, i) => {
        if (!ctl.crew.includes(r.participant.id)) return;
        y += k.lanes[i].y - k.lanes[i].size * 0.4;
        seen++;
      });
      const zoom = duel && !reduce ? CLIMAX_ZOOM : 1;
      c.zoom += (zoom - c.zoom) * ease(ZOOM_RATE);
      // low enough that the nearest lane's name stays above the screen's safe edge
      const lowest = k.bottom - (k.floor - k.bottom) / (CLIMAX_ZOOM - 1);
      c.focusY += (Math.max(lowest, seen ? y / seen : k.top) - c.focusY) * ease(ZOOM_RATE);
    }
    const fx = k.finishX - size * 0.6;
    if (sceneRef.current)
      sceneRef.current.style.transform = `translate(${fx * (1 - c.zoom)}px, ${c.focusY * (1 - c.zoom)}px) scale(${c.zoom})`;
    // what the screen's safe edges are inside the zoomed scene
    const safeL = fx - (fx - k.left) / c.zoom;
    const safeR = fx + (k.right - fx) / c.zoom;

    for (const l of layers.current.values()) {
      l.el.style.transform = `translateX(${-((c.ran * l.speed) % l.tile)}px)`;
      if (l.fast) l.el.style.opacity = reduce ? '0' : String(Math.max(0, Math.min(0.8, (c.lead - 0.12) * 2.4)));
    }

    // ---- bands across the track: matrix = lean + place ----
    const tall = k.bottom - k.top;
    const cross = (el: HTMLDivElement | null, progress: number) => {
      if (!el) return;
      const far = xAt(k, 0, progress, c.at, c.px);
      const near = xAt(k, 1, progress, c.at, c.px);
      const out = Math.min(far, near) > k.w * 1.1 || Math.max(far, near) < -k.w * 0.1;
      el.style.opacity = out ? '0' : '1';
      el.style.transform = `matrix(1, 0, ${(near - far) / tall}, 1, ${far}, ${k.top})`;
    };
    const from = Math.ceil((c.at - (k.eye * 1.35) / c.px) / SEAM_EVERY);
    seamEls.current.forEach((el, i) => {
      const at = (from + i) * SEAM_EVERY;
      cross(el, at > 0 && at < 100 ? at : -999);
    });
    cross(startEl.current, 0);
    cross(lineEl.current, 100);
    const far = xAt(k, 0, 100, c.at, c.px);
    const near = xAt(k, 1, 100, c.at, c.px);
    const gate = far < k.w * 1.3 ? '1' : '0';
    // the push-in must not lift the banner under the HUD: it keeps its height on the screen
    const bannerY = (k.bannerY - c.focusY * (1 - c.zoom)) / c.zoom;
    // the legs reach from the ground to behind the banner
    const legTop = bannerY + k.bannerH * 0.6;
    const leg = (el: HTMLDivElement | null, x: number, ground: number, long: number) => {
      if (el) el.style.transform = `translate(${x}px, ${ground}px) scaleY(${(ground - legTop) / long})`;
    };
    leg(legFarEl.current, far, k.top + 4, k.top - k.bannerY);
    leg(legNearEl.current, near, k.bottom + 6, k.bottom - k.bannerY);
    if (bannerEl.current) bannerEl.current.style.transform = `translate(${(far + near) / 2}px, ${bannerY}px)`;
    for (const el of [legFarEl, legNearEl, bannerEl]) if (el.current) el.current.style.opacity = gate;

    // ---- runners ----
    runners.forEach((r, i) => {
      const id = r.participant.id;
      const lane = k.lanes[i];
      let x = xAt(k, lane.t, r.progress, c.at, c.px) - lane.size * NOSE;
      if (r.finished) {
        // on past the line to a resting spot, staggered by lane; those who pay stand clear of the gate
        const rest =
          Math.max(0, k.right - lane.size * 0.62 - x) * (ctl.lockedIds.includes(id) ? 0.97 : [0.62, 0.97, 0.28][i % 3]);
        const was = c.runout.get(id) ?? 0;
        const now = was + (rest - was) * (1 - Math.exp(-RUNOUT_RATE * simDt));
        c.runout.set(id, now);
        x += now;
      }
      const el = runnerEls.get(id);
      if (el) el.style.transform = `translate(${x}px, ${lane.y}px)`;
      const tag = tagEls.get(id);
      if (tag) {
        const w = tagWidths.current.get(id) ?? 0;
        const right = Math.min(safeR, Math.max(safeL + w, x - lane.size * 0.46));
        tag.style.transform = `translate(${right}px, ${lane.y - lane.size * 0.02}px)`;
      }
      const dot = dotEls.get(id);
      if (dot) dot.style.transform = `translate(${(r.progress / 100) * courseW}px, -50%)`;
    });
  };
  const drawRef = useLatest(draw);

  // name tags are kept on screen by their width; it changes with the rank and the state they show
  const tagWidths = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    for (const [id, el] of tagEls) tagWidths.current.set(id, el.firstElementChild?.clientWidth ?? 0);
    drawRef.current(0, 0);
  }, [track, runnerStates, climax.stage, lockedIds, dangerIds, tagEls, drawRef]);

  const finishRace = (sim: LiveRaceSimulation) => {
    const L = loop.current;
    if (L.finishing) return;
    L.finishing = true;
    setFinished(true);
    stopBgm();
    sound.playVictoryFanfare();
    later(() => onFinishRef.current(sim.getFinalResults()), 1600);
  };

  // Main racing loop
  const step = (realDt: number, timestamp: number) => {
    const sim = simRef.current!;
    const L = loop.current;
    if (L.finishing) return realDt;

    // ---- photo finish freeze: nothing moves, then the verdict ----
    const photo = ctl.photoStep(timestamp);
    if (photo === 'hold') return 0;
    if (photo === 'verdict' && sim.isFinished) {
      finishRace(sim);
      return realDt;
    }
    if (sim.isFinished) return realDt;

    // ---- build-up: the next arrival settles the bet rank and the front contender nears the line ----
    ctl.build(timestamp, [...sim.runners].sort(liveOrder));
    const timeScale = ctl.timeScale(timestamp, realDt);

    const { newlyFinished, leaderId, allDone } = sim.update(realDt * timeScale);

    if (timestamp - L.lastUi > 100 || allDone) {
      L.lastUi = timestamp;
      setElapsedTime(sim.elapsedSeconds);
    }
    if (!L.musicFinal && sim.runners.some((r) => r.progress >= MUSIC_FINAL_AT)) {
      L.musicFinal = true;
      setBgmFinal();
    }
    const states = sim.getStates(leaderId);
    // positions are drawn per frame; React only hears of a new order, spurt or arrival
    const shown = states.map((s) => `${s.currentRank}${s.isSurging ? 's' : ''}${s.finished ? 'f' : ''}`).join();
    if (shown !== L.shown) {
      L.shown = shown;
      setRunnerStates(states);
    }

    const danger = states
      .filter((s) => inBet(s.finished ? s.finalRank : s.currentRank))
      .sort((a, b) => (a.finished ? a.finalRank! : a.currentRank) - (b.finished ? b.finalRank! : b.currentRank));
    const nextDanger = danger.map((s) => s.participantId);
    let dangerSwapped = false;
    if (nextDanger.join() !== L.prevDanger.join()) {
      // One runner got out of the danger zone and another fell into it (not just an order change inside it)
      const escaped = L.prevDanger.find((id) => !nextDanger.includes(id));
      const caught = danger.find((s) => !L.prevDanger.includes(s.participantId));
      if (escaped && caught && !caught.finished && sim.elapsedSeconds > 1.5 && ctl.is('none')) {
        setDangerAlert({ key: timestamp, escaped: nameOf(escaped), caught: nameOf(caught.participantId) });
        if (timestamp - L.lastDangerSound > 350) {
          L.lastDangerSound = timestamp;
          sound.playDangerSwap();
          dangerSwapped = true;
        }
      }
      L.prevDanger = nextDanger;
      setDangerIds(nextDanger);
    }

    if (leaderId && leaderId !== L.prevLeader && L.prevLeader !== '' && !dangerSwapped) {
      sound.playWhoosh();
    }
    L.prevLeader = leaderId;

    for (const r of newlyFinished) {
      if (r.finishOrder === 1 && !L.firstFinished) {
        L.firstFinished = true;
        // no confetti when this very arrival is the one being photo-checked
        if (ctl.decisive === 1 && ctl.is('build')) sound.playFinishLine(true);
        else
          celebrate({
            particles: 80,
            spread: 70,
            colors: ['#F59E0B', '#EF4444', '#10B981', '#3B82F6', '#EC4899'],
            fanfare: () => sound.playFinishLine(true),
          });
      } else {
        sound.playFinishLine(false);
      }

      // A lone runner: nothing to decide, just mark it
      if (ctl.decisive === 0 && r.finishOrder === target) ctl.lock(r.participant.id);

      // The deciding arrival: freeze for the photo, reveal after
      ctl.arrive(timestamp, r, sim.runners);
    }

    if (allDone && !ctl.is('photo')) finishRace(sim);
    return realDt * timeScale;
  };
  useGameLoop(
    (dt, ts) => {
      // runners set off once the GO overlay is gone, so the start is seen
      const simDt = count < 0 ? step(dt, ts) : 0;
      draw(dt, simDt);
    },
    true,
    0.08,
  );

  const racing = started && !finished;
  const finishedRunners = runnerStates.filter((r) => r.finished).sort((a, b) => a.finalRank! - b.finalRank!);
  const finishedCount = finishedRunners.length;
  const dangerNames = (targetLocked ? lockedIds : dangerIds).map(nameOf).filter(Boolean).join('·');
  const stage = climax.stage;
  const contenders = climax.contenders;
  const spotlight = stage === 'build' || stage === 'photo';
  const lastIn = finishedRunners[finishedCount - 1];
  const lastInPlayer = lastIn && byId.get(lastIn.participantId);

  const checker = track ? Math.max(14, 22 * track.u) : 0;
  const leg = track ? Math.max(9, 15 * track.u) : 0;

  return (
    <GameShell
      game={meta}
      mood={finished ? 'win' : spotlight ? 'final' : 'calm'}
      count={count}
      goText="달려라 간식들!"
      elapsed={elapsedTime}
      remaining={{ left: finishedCount, total: n, label: '완주' }}
      music
      onCancel={onCancel}
      status={
        spotlight ? (
          <span className="lg:hidden">
            <span className="stage-chip" data-tone="final">
              슬로모션
            </span>
          </span>
        ) : null
      }
      danger={
        dangerNames && started && stage !== 'photo' ? (
          dangerAlert && !targetLocked ? (
            <DangerPill
              key={dangerAlert.key}
              locked
              label={`역전! ${dangerAlert.escaped} 탈출 →`}
              name={`${dangerAlert.caught} 위험`}
            />
          ) : (
            <DangerPill
              locked={targetLocked}
              label={targetLocked ? '당첨 확정:' : `${groupWord(target, betCount, n)} 위험:`}
              name={dangerNames}
            />
          )
        ) : (
          // keeps the buttons where they are
          <span className="stage-chip invisible" aria-hidden>
            위험
          </span>
        )
      }
    >
      <StageLayout phoneHeight="calc(100dvh - 10.75rem)">
        <div ref={fieldRef} className="absolute inset-0 isolate">
          {track && (
            <div
              className={`absolute overflow-hidden ${n > 8 ? 'race-crowd' : ''}`}
              data-paused={stage === 'photo' || undefined}
              style={{
                left: -origin.x,
                top: -origin.y,
                width: track.w,
                height: track.h,
                filter: stage === 'photo' ? 'grayscale(0.85) contrast(1.15)' : undefined,
              }}
            >
              <div ref={sceneRef} className="absolute inset-0 origin-top-left will-change-transform">
                <Scenery track={track} layers={layers} />

                {/* seams of the paving, the start and the finish line */}
                {Array.from({ length: SEAMS }, (_, i) => (
                  <div
                    key={i}
                    ref={(el) => {
                      seamEls.current[i] = el;
                    }}
                    className="race-cross"
                    style={{ width: 5 * track.u, height: track.bottom - track.top, background: 'rgba(60,14,26,0.35)' }}
                  />
                ))}
                <div
                  ref={startEl}
                  className="race-cross bg-[#FFF6E2]"
                  style={{ width: 9 * track.u, height: track.bottom - track.top }}
                />
                <div
                  ref={lineEl}
                  className="race-cross race-checker"
                  style={
                    {
                      width: checker * 2,
                      height: track.bottom - track.top,
                      '--check': `${checker * 1.2}px`,
                    } as React.CSSProperties
                  }
                />

                {/* lanes of those in the bet ranks glow */}
                {participants.map((p, i) => (
                  <div
                    key={p.id}
                    className="absolute inset-x-0 transition-opacity duration-300"
                    style={{
                      top: track.lanes[i].top,
                      height: n > 1 ? track.lanes[i].height : 0,
                      background: 'linear-gradient(90deg, rgba(255,45,95,0.75), rgba(255,45,95,0.35))',
                      // dark while the photo is checked: it must not give the holder away
                      opacity: (targetLocked
                        ? lockedIds
                        : racing && n > 1 && stage !== 'photo'
                          ? dangerIds
                          : []
                      ).includes(p.id)
                        ? n > 3
                          ? 1
                          : 0.65
                        : 0,
                    }}
                  />
                ))}

                {/* the far leg of the finish gate stands behind everyone */}
                <div ref={legFarEl} className="absolute left-0 top-0 opacity-0">
                  <div
                    className="race-leg"
                    style={{
                      left: -leg * 0.4,
                      bottom: 0,
                      width: leg * 0.8,
                      height: track.top - track.bannerY,
                    }}
                  />
                </div>

                <Streaks track={track} layers={layers} />
                {/* everyone but the contenders stands under it */}
                <div className="race-spot" style={{ zIndex: n + 1 }} data-on={spotlight || undefined} />

                {participants.map((p, i) => {
                  const s = runnerStates.find((r) => r.participantId === p.id)!;
                  const locked = lockedIds.includes(p.id);
                  // no tears before the verdict: the photo must not give it away
                  const danger =
                    dangerIds.includes(p.id) && !s.finished && racing && !targetLocked && stage !== 'photo';
                  const running = racing && count < 0 && !s.finished && stage !== 'photo';
                  const onTop = (spotlight && contenders.includes(p.id)) || locked;
                  return (
                    <Runner
                      key={p.id}
                      participant={p}
                      els={runnerEls}
                      size={track.lanes[i].size}
                      z={1 + i + (onTop ? n + 2 : 0)}
                      seat={i}
                      running={running}
                      surging={running && s.isSurging}
                      leader={s.isLeader}
                      winner={s.finalRank === 1 && stage !== 'photo'}
                      big={locked && n > 1}
                      mood={locked ? 'shock' : s.finished && stage !== 'photo' ? 'happy' : danger ? 'sweat' : 'normal'}
                    />
                  );
                })}

                {/* the near leg and the banner stand before everyone */}
                <div ref={legNearEl} className="absolute left-0 top-0 opacity-0" style={{ zIndex: 2 * n + 3 }}>
                  <div
                    className="race-leg"
                    style={{
                      left: -leg / 2,
                      bottom: 0,
                      width: leg,
                      height: track.bottom - track.bannerY,
                    }}
                  />
                </div>
                <div ref={bannerEl} className="absolute left-0 top-0 opacity-0" style={{ zIndex: 2 * n + 4 }}>
                  <div className="absolute" style={{ left: -track.bannerW / 2, top: 0 }}>
                    <GateBanner w={track.bannerW} h={track.bannerH} />
                  </div>
                </div>

                {participants.map((p, i) => {
                  const s = runnerStates.find((r) => r.participantId === p.id)!;
                  const locked = lockedIds.includes(p.id);
                  const danger = dangerIds.includes(p.id) && racing && !targetLocked && n > 1;
                  const isContender = spotlight && contenders.includes(p.id);
                  // during the photo check the contenders' ranks stay hidden until the verdict
                  const sealed = stage === 'photo' && isContender;
                  const rank = s.finalRank ?? (started ? s.currentRank : i + 1);
                  return (
                    <div
                      key={p.id}
                      ref={(el) => {
                        if (el) tagEls.set(p.id, el);
                        else tagEls.delete(p.id);
                      }}
                      className="race-runner"
                      style={{ zIndex: 2 * n + 5 + (isContender || locked ? 1 : 0) }}
                    >
                      <div
                        className="race-tag -translate-y-full transition-opacity duration-300"
                        data-tight={n > 8 || undefined}
                        data-tone={
                          sealed ? 'duel' : locked || (danger && !spotlight) ? 'pay' : isContender ? 'duel' : undefined
                        }
                        style={{ opacity: spotlight && !isContender ? 0.5 : 1 }}
                      >
                        <b data-rank={sealed ? undefined : rank}>{sealed ? '?' : rank}</b>
                        <span>{p.name}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <PhotoFlash fireKey={climax.flashKey} />
            </div>
          )}

          {/* the whole course in one strip: how far it still is, and who is where */}
          {track && (
            <div
              className="race-course transition-opacity duration-300"
              style={{
                opacity: spotlight ? 0 : 1,
                left: courseX,
                width: courseW + dot,
                bottom: track.w >= 1024 ? 4 * track.u : 10,
                height: dot + 4,
              }}
              aria-hidden
            >
              {participants.map((p) => (
                <div
                  key={p.id}
                  ref={(el) => {
                    if (el) dotEls.set(p.id, el);
                    else dotEls.delete(p.id);
                  }}
                  className="race-dot"
                  style={{
                    top: '50%',
                    width: dot,
                    height: dot,
                    background: colorOf(p).solid,
                    borderColor: (targetLocked ? lockedIds : dangerIds).includes(p.id) ? '#FF4D7D' : '#fff',
                  }}
                />
              ))}
              <Flag
                className="absolute left-full top-1/2 -translate-y-1/2 text-white fill-rose-500"
                style={{ width: dot * 1.3, height: dot * 1.3, marginLeft: dot * 0.3 }}
              />
            </div>
          )}

          {/* calls keep to the left of the finish gate on a wide screen */}
          {track && (
            <div
              className="absolute inset-y-0 left-0 z-40 pointer-events-none"
              style={{
                width: track.w >= 1024 ? track.finishX - track.bannerW * 0.6 - origin.x : '100%',
              }}
            >
              {climax.caption ? (
                <ClimaxCaption info={climax.caption} className="top-1 w-max" />
              ) : lastInPlayer && racing ? (
                <StageCall id={lastIn.finalRank!} tone={lastIn.finalRank === 1 ? 'final' : 'idle'}>
                  {lastIn.finalRank === 1 && <Trophy aria-hidden />}
                  {lastInPlayer.name} {lastIn.finalRank}위 완주
                  {lastIn.finalRank === 1 && lastInPlayer.catchphrase && <span>“{lastInPlayer.catchphrase}”</span>}
                </StageCall>
              ) : null}
            </div>
          )}

          {stage === 'build' && (
            <div className="absolute right-0 bottom-1 z-40 max-lg:hidden">
              <span className="stage-chip" data-tone="final">
                슬로모션
              </span>
            </div>
          )}
          {stage === 'photo' && <PhotoFrame />}
        </div>
      </StageLayout>
    </GameShell>
  );
};

/** One runner on its lane's ground line: shadow, dust, fire and the snack. Placed per frame through `els`. */
const Runner: React.FC<{
  participant: Participant;
  els: Map<string, HTMLDivElement>;
  size: number;
  z: number;
  seat: number;
  running: boolean;
  surging: boolean;
  leader: boolean;
  winner: boolean;
  /** Pays: grows out of the pack */
  big: boolean;
  mood: Mood;
}> = memo(({ participant: p, els, size, z, seat, running, surging, leader, winner, big, mood }) => (
  <div
    ref={(el) => {
      if (el) els.set(p.id, el);
      else els.delete(p.id);
    }}
    className="race-runner"
    style={{ zIndex: z }}
  >
    <div
      className="absolute bg-black/35"
      style={{ left: -size * 0.34, top: -size * 0.11, width: size * 0.72, height: size * 0.15, borderRadius: '50%' }}
    />
    {running && (
      <span
        className="race-dust"
        style={{
          left: -size * 0.72,
          top: -size * 0.3,
          width: size * 0.46,
          height: size * 0.3,
          animationDelay: `${-seat * 0.13}s`,
        }}
      />
    )}
    {surging && <Flame size={size} />}
    <div
      className="absolute race-lean"
      style={{
        left: -size / 2,
        top: -size * 0.97,
        width: size,
        height: size,
        transform: `rotate(${surging ? 11 : running ? 4 : 0}deg) scale(${big ? 1.28 : 1})`,
      }}
    >
      <div
        className="origin-top-left"
        style={
          {
            // the stage rebases Tailwind's spacing on wide screens; the sprite's box stays SPRITE_BASE
            '--spacing': '4px',
            width: SPRITE_BASE,
            height: SPRITE_BASE,
            transform: `scale(${size / SPRITE_BASE})`,
          } as React.CSSProperties
        }
      >
        <MemberCharacter
          participant={p}
          isRunning={running}
          isLeader={leader}
          isWinner={winner}
          mood={mood}
          size="lg"
          showDust={false}
          showCatchphrase={false}
        />
      </div>
    </div>
  </div>
));

/** What a spurt leaves behind: fire at the runner's back and dashes of speed */
const Flame: React.FC<{ size: number }> = ({ size }) => (
  <>
    <span
      className="race-dash"
      style={{ left: -size * 1.3, top: -size * 0.86, width: size * 0.66, height: size * 0.62 }}
    />
    <svg
      viewBox="0 0 100 70"
      className="race-flame overflow-visible"
      style={{ left: -size * 0.98, top: -size * 0.74, width: size * 0.8, height: size * 0.56 }}
      aria-hidden
    >
      <path
        d="M100 4 C66 -4 52 14 30 8 C40 18 30 24 4 24 C22 32 18 38 0 48 C24 48 34 50 26 64 C50 56 70 76 100 62 Q116 34 100 4 Z"
        fill="#F4452F"
      />
      <path d="M100 14 C74 10 62 22 46 20 C52 28 42 32 24 36 C42 42 46 46 42 54 C62 50 76 62 100 54 Z" fill="#FF9A2E" />
      <path d="M100 24 C84 22 74 30 62 32 C68 36 64 40 58 45 C74 46 84 50 100 46 Z" fill="#FFE680" />
    </svg>
  </>
);
