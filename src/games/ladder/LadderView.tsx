import React, { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { Drum, Sparkles } from 'lucide-react';
import { GameViewProps, Participant } from '../../types';
import { CharacterSprite } from '../../components/character/MemberCharacter';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { gameNow } from '../../utils/pause';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useElementSize, useFastToggle, useGameLoop, useLatest } from '../shared/hooks';
import { StageCall, StageCard, StageLayout } from '../stage/Stage';
import { LADDER_PACE, LADDER_REDUCED_PACE, LadderShow, createLadderGame } from './engine';
import { Camera, Geometry, Seg, buildGeometry, closeShot, nameEms, nameRows, neonColors, segShare } from './layout';
import { StallBacks, StallFronts } from './Stalls';
import { meta } from './meta';
import { moveLayer } from '../stage/layer';
import { type Mood } from '../../data/roster';
import { groupWord } from '../../data/betItems';

/** Burst pool size (rung crossings reuse these elements) */
const BURSTS = 8;
/** The first line waits until the riders have left the top of the field */
const FIRST_LINE = 1500;
const RUNG_COLOR = '#FFE9A8';

/**
 * A lit glass tube across a box: glow, colored glass, white core (`angle`: direction across the tube). Stacked plain
 * fills, not one gradient of eight stops: that shader took down the TV emulator's renderer.
 */
const tubeLight = (color: string, angle: number) => {
  const band = (share: string) => (angle === 180 ? `100% ${share}` : `${share} 100%`);
  return [
    `linear-gradient(#fff, #fff) center / ${band('7%')} no-repeat`,
    `linear-gradient(${color}, ${color}) center / ${band('24%')} no-repeat`,
    `linear-gradient(${angle}deg, transparent, ${color}99, transparent)`,
  ].join(', ');
};

/** Lit share of a lane's first trail piece, which hangs from the beam while its ride starts above it */
const beamShare = (g: Geometry, s: Seg, share: number) =>
  Math.max(0, (s.y1 + (s.y2 - s.y1) * share - g.beamY) / (s.y2 - g.beamY));

/** Riders are drawn once per mood; their movement is on the wrapper */
const Rider = React.memo<{ participant: Participant; mood: Mood }>(({ participant: p, mood }) => (
  <CharacterSprite character={p.character} color={p.color} accessory={p.accessory} mood={mood} />
));

/** Rails hanging from the beam, each lit in the color of the one who starts on it and fading to plain glass below */
const Rails = React.memo<{ g: Geometry; colors: string[]; betSlots: number[] }>(({ g, colors, betSlots }) => {
  const top = g.beamY;
  const bottom = g.stall.top + g.stall.awning * 0.5;
  const w = g.tube;
  const half = g.colW * colors.length * 0.5;
  const beamH = Math.max(6, g.char * 0.1);
  return (
    <svg width={g.width} height={g.height} className="absolute inset-0 overflow-visible" aria-hidden>
      <defs>
        {colors.map((c, i) => (
          <linearGradient
            key={i}
            id={`ladder-rail${i}`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1={top}
            x2="0"
            y2={bottom}
          >
            <stop offset="0" stopColor={c} />
            <stop offset="0.5" stopColor={c} stopOpacity="0.7" />
            <stop offset="0.8" stopColor={betSlots.includes(i) ? '#FF5C6C' : '#9FB8C4'} stopOpacity="0.5" />
            <stop offset="1" stopColor={betSlots.includes(i) ? '#FF3B4E' : '#9FB8C4'} stopOpacity="0.9" />
          </linearGradient>
        ))}
        <linearGradient id="ladder-beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#C98B4E" />
          <stop offset="1" stopColor="#6A3D1F" />
        </linearGradient>
      </defs>
      {colors.map((_, c) => (
        <g key={c} stroke={`url(#ladder-rail${c})`} strokeLinecap="round">
          {/* a hair off vertical: a gradient stroke needs a box with a width */}
          <path d={`M${g.xOf(c)} ${top} L${g.xOf(c) + 0.01} ${bottom}`} strokeWidth={w * 2.6} opacity={0.2} />
          <path d={`M${g.xOf(c)} ${top} L${g.xOf(c) + 0.01} ${bottom}`} strokeWidth={w} opacity={0.9} />
        </g>
      ))}
      {/* the beam everyone stands on */}
      <rect x={g.width / 2 - half} y={top} width={half * 2} height={beamH} rx={beamH / 3} fill="url(#ladder-beam)" />
      <rect
        x={g.width / 2 - half}
        y={top}
        width={half * 2}
        height={beamH * 0.22}
        rx={beamH / 9}
        fill="#FFDFA6"
        opacity={0.8}
      />
      {colors.map((c, i) => (
        <circle
          key={i}
          cx={g.xOf(i)}
          cy={top + beamH * 0.6}
          r={w * 0.95}
          fill={c}
          stroke="#FFF"
          strokeWidth={w * 0.25}
        />
      ))}
    </svg>
  );
});

/** One rider's way as tube pieces; the loop lights them up by scaling (`data-seg`) */
const Trail = React.memo<{
  g: Geometry;
  lane: number;
  color: string;
  setEl: (i: number, el: HTMLElement | null) => void;
}>(({ g, lane, color, setEl }) => {
  const t = g.tube * 3.4;
  const cap = g.tube * 0.85;
  return (
    <>
      {g.lanes[lane].segs.map((s, i) => {
        const across = s.rung >= 0;
        const y1 = i ? s.y1 : g.beamY;
        const len = Math.abs(across ? s.x2 - s.x1 : s.y2 - y1) + cap * 2;
        const back = across && s.x2 < s.x1;
        return (
          <div
            key={i}
            ref={(el) => setEl(i, el)}
            className="absolute"
            style={{
              left: across ? Math.min(s.x1, s.x2) - cap : s.x1 - t / 2,
              top: across ? s.y1 - t / 2 : y1 - cap,
              width: across ? len : t,
              height: across ? t : len,
              transformOrigin: across ? (back ? '100% 50%' : '0 50%') : '50% 0',
              transform: 'scale(0)',
              background: tubeLight(color, across ? 180 : 90),
            }}
          />
        );
      })}
    </>
  );
});

export const LadderView: React.FC<GameViewProps> = ({ participants, targetRank, targetCount, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);

  const reduced = useMemo(prefersReducedMotion, []);
  const showRef = useRef<LadderShow | null>(null);
  if (!showRef.current) {
    showRef.current = new LadderShow(
      createLadderGame(participants, targetRank, undefined, targetCount),
      reduced ? LADDER_REDUCED_PACE : LADDER_PACE,
    );
  }
  const show = showRef.current;
  const game = show.game;
  const n = game.riders.length;
  const target = game.target;
  const multi = game.count > 1;
  const betWord = groupWord(target, game.count, n);
  const colors = useMemo(() => neonColors(game), [game]);

  // ---- layout ----
  const fieldRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(fieldRef);
  /** 100 stage pixels wide: the stage's unit in CSS pixels */
  const suRef = useRef<HTMLDivElement>(null);
  const su = useElementSize(suRef, { w: 100, h: 0 }).w / 100;
  const geom = useMemo(
    () => (n > 1 && size.w > 0 && size.h > 0 ? buildGeometry(game, size.w, size.h, su) : null),
    [game, n, size.w, size.h, su],
  );
  const shot = useMemo(() => geom && closeShot(game, geom), [game, geom]);
  const geomRef = useLatest(geom);
  const shotRef = useLatest(shot);
  const names = useMemo(() => geom && game.riders.map((p) => nameRows(p.name, nameEms(geom))), [game, geom]);

  // ---- live state (the show object is the source of truth; this only triggers renders) ----
  const [, setTick] = useState(0);
  const [hitKey, setHitKey] = useState(0);
  /** Riders are off the beam: there is room for a line at the top */
  const [away, setAway] = useState(false);
  /** The rider on the rail of each bet stall (every rung crossed can change them) */
  const [heading, setHeading] = useState<number[]>(game.betSlots);
  const worldRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const riderEls = useRef<(HTMLDivElement | null)[]>([]);
  const bodyEls = useRef<(HTMLDivElement | null)[]>([]);
  const tagEls = useRef<(HTMLDivElement | null)[]>([]);
  const signEls = useRef<(HTMLLIElement | null)[]>([]);
  const rungEls = useRef<(HTMLDivElement | null)[]>([]);
  const coneEls = useRef<(HTMLDivElement | null)[]>([]);
  const burstEls = useRef<(HTMLDivElement | null)[]>([]);
  const segEls = useMemo(() => game.lanes.map(() => [] as (HTMLElement | null)[]), [game]);
  const setSegs = useMemo(
    () => segEls.map((els) => (i: number, el: HTMLElement | null) => void (els[i] = el)),
    [segEls],
  );

  // per-frame state of the loop below
  const loop = useRef({
    lastPluck: 0,
    drumStop: null as (() => void) | null,
    drumSpeed: 1,
    crossed: new Array<number>(n).fill(0),
    burst: 0,
    cam: { z: 1, x: 0, y: 0 } as Camera,
    /** What the trail pieces show now, per lane; void when the geometry changes */
    drawn: [] as number[][],
    drawnFor: null as Geometry | null,
    /** Size of each name tag */
    tagSize: [] as { w: number; h: number }[],
  });
  useEffect(() => () => loop.current.drumStop?.(), []);

  /** A crossing: the rung flares and a burst goes off at its middle */
  const flare = (g: Geometry, rung: number, color: string) => {
    const L = loop.current;
    const r = game.ladder.rungs[rung];
    rungEls.current[rung]?.lastElementChild?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 520,
      easing: 'ease-out',
    });
    const el = burstEls.current[L.burst];
    L.burst = (L.burst + 1) % BURSTS;
    if (!el || reduced) return;
    el.style.color = color;
    const at = `translate(${g.xOf(r.left + 0.5)}px, ${g.yOf(r.y)}px)`;
    el.animate(
      [
        { opacity: 1, transform: `${at} scale(0.3) rotate(0deg)` },
        { opacity: 0, transform: `${at} scale(1.5) rotate(40deg)` },
      ],
      { duration: 420, easing: 'ease-out' },
    );
  };

  const draw = (ts: number, dt: number) => {
    const g = geomRef.current;
    const to = shotRef.current;
    if (!g || !to) return;
    const L = loop.current;
    const { crossed, cam } = L;
    const f = show.progress;
    if (L.drawnFor !== g) {
      L.drawnFor = g;
      L.drawn = g.lanes.map((l) => l.segs.map(() => 0));
      L.tagSize = tagEls.current.map((el) => {
        const box = el?.firstElementChild as HTMLElement | null;
        return { w: box?.offsetWidth ?? 0, h: box?.offsetHeight ?? 0 };
      });
    }

    // camera: closes in on the bet stalls for the last stretch, then holds
    const close = !reduced && (show.stage === 'slow' || show.stage === 'done');
    const goal = close ? to.z : 1;
    const z = Math.abs(goal - cam.z) < 0.002 ? goal : cam.z + (goal - cam.z) * Math.min(1, dt * 2.6);
    const k = to.z > 1 ? (z - 1) / (to.z - 1) : 0;
    cam.z = z;
    cam.x = to.x * k;
    cam.y = to.y * k;
    if (shadeRef.current) shadeRef.current.style.opacity = String(k);
    if (worldRef.current) worldRef.current.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${z})`;
    /** A label half out of the shot is taken away whole */
    const inShot = (x: number, half: number) => {
      const sx = cam.x + x * z;
      return sx - half * z >= -2 && sx + half * z <= g.width + 2;
    };

    g.lanes.forEach((lane, s) => {
      const u = f * lane.units;
      const i = Math.max(
        0,
        lane.segs.findIndex((seg) => u <= seg.u2),
      );
      const seg = f >= 1 ? lane.segs[lane.segs.length - 1] : lane.segs[i];
      const share = segShare(seg, u);
      const x = seg.x1 + (seg.x2 - seg.x1) * share;
      const y = seg.y1 + (seg.y2 - seg.y1) * share;
      let lift = 0;
      let pose = '';
      if (!reduced && f > 0 && f < 1) {
        if (seg.rung >= 0) {
          // both riders of a rung jump: the one going right over the other
          const right = seg.x2 > seg.x1;
          const arc = Math.sin(Math.PI * share);
          lift = -arc * g.char * (right ? 0.34 : 0.08);
          pose = `rotate(${(right ? 14 : -14) * arc}deg) scale(${1 + arc * (right ? 0.14 : -0.06)})`;
        } else pose = `rotate(${Math.sin(ts / 130 + s * 1.7) * 5}deg)`;
      }
      const rider = riderEls.current[s];
      if (rider) moveLayer(rider, `translate3d(${x.toFixed(1)}px, ${(y + lift).toFixed(1)}px, 0)`, z);
      const body = bodyEls.current[s];
      if (body) body.style.transform = pose;
      const tag = tagEls.current[s];
      if (tag) {
        // at the feet, kept over the signs; it passes behind the awning with the rider and lands on the counter
        const low = g.signTop - L.tagSize[s].h - 2;
        const drop = Math.max(0, (y - g.railEnd) / (g.endY - g.railEnd));
        const at = drop > 0 ? low + (g.endY + g.char * 0.41 - low) * drop : Math.min(y + lift + g.char * 0.41, low);
        moveLayer(tag, `translate3d(${x.toFixed(1)}px, ${at.toFixed(1)}px, 0)`, z);
        tag.style.opacity = inShot(x, L.tagSize[s].w / 2) && (drop < 0.08 || drop > 0.82) ? '1' : '0';
      }

      // trail: pieces behind the rider are lit, the one under them grows
      const drawn = L.drawn[s];
      lane.segs.forEach((piece, j) => {
        // the first piece starts under the beam, the rider above it
        const v = f <= 0 ? 0 : j ? segShare(piece, u) : beamShare(g, piece, segShare(piece, u));
        if (drawn[j] === v) return;
        drawn[j] = v;
        const el = segEls[s][j];
        if (el) el.style.transform = v === 0 ? 'scale(0)' : piece.rung >= 0 ? `scaleX(${v})` : `scaleY(${v})`;
      });

      while (crossed[s] < lane.crossings.length && lane.crossings[crossed[s]].at <= f) {
        const { rung } = lane.crossings[crossed[s]];
        crossed[s]++;
        if (!startedRef.current) continue;
        flare(g, rung, colors[s]);
        if (ts - L.lastPluck > 70) {
          L.lastPluck = ts;
          sound.playPluck(0.3 + (s / Math.max(1, n - 1)) * 0.6, 0.035);
        }
      }
    });
    // after k crossings a rider is on the rail of path point 2k
    const onRail = (slot: number) =>
      game.lanes.filter((l, s) => l.path.points[2 * crossed[s]]?.col === slot).map((l) => l.start);
    // while two riders swap, the rail holds none or both: the one before stays named until it is settled
    setHeading((h) => {
      const on = game.betSlots.map((slot) => {
        const riders = onRail(slot);
        return riders.length === 1 ? riders[0] : -1;
      });
      // unless that one is already on the next bet rail
      const now = on.map((r, i) => (r >= 0 ? r : on.includes(h[i]) ? -1 : h[i]));
      return h.join() === now.join() ? h : now;
    });
    g.rungAt.forEach((at, i) => {
      const el = rungEls.current[i];
      if (el) el.style.opacity = f > 0 && at <= f ? '1' : '0';
    });
    signEls.current.forEach((el, c) => {
      if (el) el.style.opacity = inShot(g.xOf(c), g.stall.w * 0.36) ? '1' : '0';
    });
    // the light on the bet stalls narrows as everyone comes down
    for (const el of coneEls.current) {
      if (!el) continue;
      el.style.transform = `scaleX(${(2.6 - 1.6 * f).toFixed(3)})`;
      el.style.opacity = (0.16 + 0.5 * f * f).toFixed(3);
    }
  };

  useGameLoop((dt, ts) => {
    const L = loop.current;
    const speed = () => (fastRef.current ? 2 : 1);
    const startDrum = () => {
      L.drumStop?.();
      L.drumSpeed = speed();
      L.drumStop = sound.playDrumroll(Math.max(0.3, (show.endAt - show.t) / L.drumSpeed));
    };

    if (startedRef.current && !show.isFinished) {
      const events = show.update(dt * speed());
      for (const e of events) {
        if (e.type === 'ride') {
          sound.playGo();
          later(() => setAway(true), FIRST_LINE);
        } else if (e.type === 'slow') {
          sound.playWhoosh();
          if (!reduced) startDrum();
        } else if (e.type === 'land') {
          L.drumStop?.();
          L.drumStop = null;
          setHitKey((k) => k + 1);
          flashRef.current?.animate([{ opacity: reduced ? 0.25 : 0.7 }, { opacity: 0 }], {
            duration: 600,
            easing: 'ease-out',
          });
          sound.playReveal();
          later(() => sound.playBusted(), 250);
        } else if (e.type === 'finish') {
          later(() => celebrate({ particles: 90, originY: 0.75, spread: 80 }), 1100);
          later(() => onFinishRef.current(show.results()), n > 1 ? 3000 : 1500);
        }
      }
      if (events.length) setTick((x) => x + 1);
      if (L.drumStop && speed() !== L.drumSpeed && show.stage === 'slow') startDrum();
    }
    // Also before the start, so a resize keeps everything in place.
    draw(ts, dt * speed());
  }, true);

  // riders and trails get their place before the first paint, and again whenever the field resizes
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => draw(gameNow(), 0), [geom]);

  // ---- derived UI ----
  const stage = show.stage;
  const done = stage === 'done';
  const riding = stage === 'ride' || stage === 'slow';
  const payerNames = game.payers.map((s) => game.lanes[s].participant.name).join('·');
  const headingName = heading.flatMap((s) => game.riders[s]?.name ?? []).join('·');
  const pays = (s: number) => done && game.payers.includes(s);
  const isHot = (s: number) => pays(s) || (riding && heading.includes(s));

  let danger: React.ReactNode = null;
  if (n > 1 && done) danger = <DangerPill locked label="당첨 확정:" name={payerNames} />;
  else if (n > 1 && riding) danger = <DangerPill locked={false} pulse label="지금 당첨 칸 쪽:" name={headingName} />;
  else if (n > 1)
    danger = <DangerPill locked={false} label="당첨 칸에 떨어지면" name={`${multi ? betWord : `${target}등`} 당첨`} />;

  const solo = n === 1 ? game.riders[0] : null;

  return (
    <GameShell
      game={meta}
      mood={done ? 'win' : stage === 'slow' ? 'final' : 'calm'}
      count={count}
      goText={n > 1 ? `${n}명 동시 출발!` : `${meta.startLabel}!`}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        <span className="stage-chip">
          {n}명 · 카드 {n}장
        </span>
      }
      danger={danger}
    >
      <StageLayout phoneHeight="calc(100dvh - 10.75rem)">
        <div ref={suRef} className="absolute invisible h-0" style={{ width: 'calc(var(--su) * 100)' }} />
        <div ref={fieldRef} className="absolute inset-0">
          {solo && (
            <>
              <div className="absolute left-1/2 top-[12%] h-[48%] aspect-square -translate-x-1/2">
                <Rider participant={solo} mood="happy" />
              </div>
              <StageCard at="bottom" title={`${solo.name} ${target}등`} sub="혼자 참가" />
            </>
          )}
          {geom && names && (
            <div className={`absolute inset-0 ${hitKey ? 'animate-shake' : ''}`}>
              {/* the market behind steps back, so the neon is the brightest thing on the stage */}
              <div className="absolute -inset-[45%]" style={{ background: 'rgba(3, 14, 22, 0.4)' }} aria-hidden />
              <div ref={worldRef} className="absolute inset-0 origin-top-left">
                {game.betSlots.map((c, i) => {
                  const w = geom.stall.w * 1.25;
                  const top = -geom.height * 0.2;
                  return (
                    <div
                      key={c}
                      ref={(el) => {
                        coneEls.current[i] = el;
                      }}
                      className="absolute pointer-events-none"
                      style={{
                        left: geom.xOf(c) - w / 2,
                        top,
                        width: w,
                        height: geom.height - top,
                        opacity: 0.16,
                        background:
                          'linear-gradient(rgba(255, 196, 130, 0.55), rgba(255, 100, 90, 0.6) 80%, transparent)',
                        clipPath: 'polygon(40% 0, 60% 0, 100% 100%, 0 100%)',
                      }}
                      aria-hidden
                    />
                  );
                })}
                {game.betSlots.map((c) => {
                  const [w, h] = [geom.stall.w * 2.3, (geom.height - geom.stall.top) * 1.7];
                  return (
                    <div
                      key={c}
                      className="absolute animate-pulse"
                      style={{
                        left: geom.xOf(c) - w / 2,
                        top: (geom.height + geom.stall.top - h) / 2,
                        width: w,
                        height: h,
                        background: 'radial-gradient(closest-side, rgba(255, 59, 78, 0.85), transparent)',
                      }}
                      aria-hidden
                    />
                  );
                })}
                <StallBacks game={game} g={geom} />
                <Rails g={geom} colors={colors} betSlots={game.betSlots} />
                {/* rungs: hidden until a rider reaches them, so nobody can trace ahead */}
                <div
                  role="img"
                  aria-label={`사다리 ${n}줄, 가로줄은 지나갈 때 보입니다`}
                  className="absolute inset-0 pointer-events-none"
                >
                  {game.ladder.rungs.map((r, i) => {
                    const h = geom.tube * 5;
                    return (
                      <div
                        key={i}
                        ref={(el) => {
                          rungEls.current[i] = el;
                        }}
                        className="absolute"
                        style={{
                          left: geom.xOf(r.left),
                          top: geom.yOf(r.y) - h / 2,
                          width: geom.colW,
                          height: h,
                          opacity: 0,
                        }}
                      >
                        <div
                          className="absolute inset-0 opacity-45"
                          style={{
                            background: `linear-gradient(transparent 12%, ${RUNG_COLOR}66 50%, transparent 88%)`,
                          }}
                        />
                        <div
                          className="absolute inset-0 opacity-0"
                          style={{ background: tubeLight(RUNG_COLOR, 180) }}
                        />
                      </div>
                    );
                  })}
                  {game.lanes.map((_, s) => (
                    <div
                      key={s}
                      className="transition-opacity duration-500"
                      style={{ opacity: done && !pays(s) ? 0.3 : 1 }}
                    >
                      <Trail g={geom} lane={s} color={colors[s]} setEl={setSegs[s]} />
                    </div>
                  ))}
                </div>

                {/* riders */}
                {game.riders.map((p, s) => {
                  const hot = isHot(s);
                  const mood: Mood = pays(s) ? 'sweat' : done ? 'happy' : hot ? 'shock' : 'normal';
                  return (
                    <div
                      key={p.id}
                      ref={(el) => {
                        riderEls.current[s] = el;
                      }}
                      className="absolute left-0 top-0 w-0 h-0 pointer-events-none"
                      aria-hidden
                    >
                      <div
                        className="absolute rounded-full transition-opacity duration-200"
                        style={{
                          left: -geom.char * 0.72,
                          top: -geom.char * 0.72,
                          width: geom.char * 1.44,
                          height: geom.char * 1.44,
                          opacity: hot ? 1 : 0.55,
                          background: `radial-gradient(closest-side, ${hot ? '#FF2F4F' : colors[s]}cc, ${hot ? '#FF2F4F' : colors[s]}00)`,
                        }}
                      />
                      <div
                        ref={(el) => {
                          bodyEls.current[s] = el;
                        }}
                        className="absolute will-change-transform"
                        style={{
                          left: -geom.char / 2,
                          top: -geom.char / 2,
                          width: geom.char,
                          height: geom.char,
                        }}
                      >
                        <Rider participant={p} mood={mood} />
                      </div>
                    </div>
                  );
                })}

                {Array.from({ length: BURSTS }, (_, i) => (
                  <div
                    key={`burst-${i}`}
                    ref={(el) => {
                      burstEls.current[i] = el;
                    }}
                    className="absolute left-0 top-0 w-0 h-0 opacity-0 pointer-events-none"
                    aria-hidden
                  >
                    <svg
                      viewBox="-50 -50 100 100"
                      className="absolute"
                      style={{
                        left: -geom.char * 0.6,
                        top: -geom.char * 0.6,
                        width: geom.char * 1.2,
                        height: geom.char * 1.2,
                      }}
                    >
                      <path
                        d="M0 -50 L7 -15 L35 -35 L15 -7 L50 0 L15 7 L35 35 L7 15 L0 50 L-7 15 L-35 35 L-15 7 L-50 0 L-15 -7 L-35 -35 L-7 -15 Z"
                        fill="currentColor"
                      />
                      <circle r="16" fill="#FFF" />
                    </svg>
                  </div>
                ))}

                <StallFronts game={game} g={geom} />

                {/* face-up ranks on the awnings; the bet stall is marked */}
                <ol>
                  {game.cards.map((rank, c) => {
                    const bet = game.betSlots.includes(c);
                    const who = done ? game.lanes.find((l) => l.end === c)?.participant : null;
                    const { w, top, awning } = geom.stall;
                    const stacked = bet && geom.stackSign;
                    return (
                      <li
                        key={c}
                        ref={(el) => {
                          signEls.current[c] = el;
                        }}
                        className="absolute flex justify-center"
                        style={{ left: geom.xOf(c) - w / 2, width: w, bottom: geom.height - top - awning * 0.94 }}
                      >
                        <div
                          role="img"
                          aria-label={`${c + 1}번 칸 ${rank}등${bet ? ' 당첨' : ''}${who ? ` ${who.name}` : ''}`}
                          className={`flex items-center justify-center whitespace-nowrap rounded-[0.35em] font-black leading-[1.15] tabular-nums ${
                            stacked ? 'flex-col px-[0.2em]' : 'gap-[0.3em] px-[0.4em]'
                          } ${bet ? 'bg-rose-700 text-amber-200' : 'bg-slate-950/75 text-white'} `}
                          style={{
                            fontSize: geom.rankFont,
                            border: bet ? `${Math.max(1.5, geom.rankFont * 0.08)}px solid #FFD27A` : undefined,
                          }}
                        >
                          {bet && <span>당첨</span>}
                          <span>
                            {rank}
                            {(w >= geom.rankFont * 3.2 || rank < 10) && '등'}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>

                {/* names ride along over everything, and end up on the counters */}
                {game.riders.map((p, s) => (
                  <div
                    key={p.id}
                    ref={(el) => {
                      tagEls.current[s] = el;
                    }}
                    className="absolute left-0 top-0 pointer-events-none"
                    style={{ zIndex: isHot(s) ? 1 : undefined }}
                  >
                    <div
                      className={`absolute left-0 top-0 -translate-x-1/2 text-center whitespace-nowrap rounded-[0.35em] px-[0.3em] font-black leading-[1.15] text-white ${
                        isHot(s) ? 'bg-rose-600' : 'bg-slate-950/85'
                      }`}
                      style={{ fontSize: geom.nameFont, borderBottom: `2px solid ${colors[s]}` }}
                      title={p.name}
                    >
                      {names[s].map((row, i) => (
                        <div key={i}>{row}</div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {/* under the top lines while the neon runs behind them in the closing shot */}
              <div
                ref={shadeRef}
                className="absolute -inset-x-[100vmax] -top-[30%] h-[58%] opacity-0 pointer-events-none"
                style={{ background: 'linear-gradient(rgba(4, 12, 20, 0.92) 55%, transparent)' }}
                aria-hidden
              />
              <div
                ref={flashRef}
                className="absolute -inset-[45%] bg-rose-200 opacity-0 pointer-events-none"
                aria-hidden
              />
            </div>
          )}

          <div aria-live="polite">
            {n > 1 &&
              (done ? (
                <StageCard
                  at="top"
                  tone="pay"
                  title={
                    <>
                      <Sparkles aria-hidden />
                      <span className="break-keep wrap-anywhere">
                        {payerNames} {multi ? betWord : `${target}등`} 당첨
                      </span>
                    </>
                  }
                  sub={`${game.betSlots.map((c) => c + 1).join('·')}번 칸이 당첨 카드`}
                />
              ) : stage === 'slow' ? (
                <StageCall id="slow" tone="final">
                  <Drum aria-hidden />
                  두근두근…
                </StageCall>
              ) : stage === 'ride' && away ? (
                <StageCall id="rungs">가로줄은 지나갈 때 나타납니다</StageCall>
              ) : null)}
          </div>
        </div>
      </StageLayout>
    </GameShell>
  );
};
