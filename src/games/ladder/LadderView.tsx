import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Drum, Sparkles, Users } from 'lucide-react';
import { GameViewProps } from '../../types';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useElementWidth, useFastToggle, useGameLoop, useLatest } from '../shared/hooks';
import { LADDER_PACE, LADDER_REDUCED_PACE, LadderGame, LadderShow, createLadderGame } from './engine';
import { meta } from './meta';
import { emojiOf } from '../../data/roster';

/** Path colours, one per rider (rose is kept for the bet card) */
const PATH_COLORS = [
  '#3B82F6',
  '#F59E0B',
  '#10B981',
  '#8B5CF6',
  '#06B6D4',
  '#F97316',
  '#65A30D',
  '#6366F1',
  '#14B8A6',
  '#D946EF',
  '#0EA5E9',
  '#CA8A04',
];
const BET_COLOR = '#E11D48';
const PAD_Y = 18;
/** A rung crossing counts as this share of a column in ride time, so wide columns don't stall a rider */
const CROSS_SHARE = 0.45;

interface LaneGeom {
  pts: { x: number; y: number }[];
  /** cumulative pixel length at each point */
  cum: number[];
  /** cumulative ride units at each point (crossings shortened) */
  units: number[];
  total: number;
  totalUnits: number;
  /** ride share at which each crossing starts */
  crossings: number[];
}

interface Geometry {
  width: number;
  height: number;
  colW: number;
  strokeW: number;
  tokenR: number;
  lanes: LaneGeom[];
  /** ride share at which each rung first gets ridden (it appears then) */
  rungAt: number[];
}

function buildGeometry(game: LadderGame, width: number, height: number): Geometry {
  const n = game.riders.length;
  const colW = width / Math.max(1, n);
  const strokeW = Math.max(3, Math.min(5, colW * 0.09));
  const tokenR = Math.max(9, Math.min(15, colW * 0.3));
  const off = strokeW * 0.55;
  const xOf = (c: number) => (c + 0.5) * colW;
  const yOf = (y: number) => PAD_Y + y * (height - PAD_Y * 2);
  const rungs = game.ladder.rungs;
  const rungAt: number[] = new Array(rungs.length).fill(1);
  const lanes = game.lanes.map((lane) => {
    const src = lane.path.points;
    const pts = src.map((p, i) => {
      // Two riders cross every rung in opposite directions: shift them apart so both stay visible.
      const next = src[i + 1];
      const prev = src[i - 1];
      let dy = 0;
      if (next && next.y === p.y && i > 0) dy = next.col > p.col ? -off : off;
      else if (prev && prev.y === p.y && i < src.length - 1) dy = p.col > prev.col ? -off : off;
      return { x: xOf(p.col), y: yOf(p.y) + dy };
    });
    const cum = [0];
    const units = [0];
    const crossAt: { rung: number; unit: number }[] = [];
    for (let i = 1; i < pts.length; i++) {
      const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      cum.push(cum[i - 1] + len);
      const crossing = src[i].y === src[i - 1].y;
      if (crossing) {
        const left = Math.min(src[i].col, src[i - 1].col);
        crossAt.push({ rung: rungs.findIndex((r) => r.left === left && r.y === src[i].y), unit: units[i - 1] });
      }
      units.push(units[i - 1] + (crossing ? colW * CROSS_SHARE : len));
    }
    const totalUnits = units[units.length - 1] || 1;
    crossAt.forEach((c) => {
      if (c.rung >= 0) rungAt[c.rung] = Math.min(rungAt[c.rung], c.unit / totalUnits);
    });
    return {
      pts,
      cum,
      units,
      total: cum[cum.length - 1],
      totalUnits,
      crossings: crossAt.map((c) => c.unit / totalUnits),
    };
  });
  return { width, height, colW, strokeW, tokenR, lanes, rungAt };
}

/** Position and drawn length after a ride share `f` (0..1) of this lane */
function rideAt(lane: LaneGeom, f: number): { x: number; y: number; dist: number } {
  const u = Math.min(1, Math.max(0, f)) * lane.totalUnits;
  const { pts, cum, units } = lane;
  for (let i = 1; i < pts.length; i++) {
    if (units[i] >= u) {
      const k = (u - units[i - 1]) / (units[i] - units[i - 1] || 1);
      return {
        x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k,
        y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k,
        dist: cum[i - 1] + (cum[i] - cum[i - 1]) * k,
      };
    }
  }
  const last = pts[pts.length - 1];
  return { x: last.x, y: last.y, dist: lane.total };
}

export const LadderView: React.FC<GameViewProps> = ({ participants, targetRank, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);

  const reduced = useMemo(prefersReducedMotion, []);
  const showRef = useRef<LadderShow | null>(null);
  if (!showRef.current) {
    showRef.current = new LadderShow(
      createLadderGame(participants, targetRank),
      reduced ? LADDER_REDUCED_PACE : LADDER_PACE,
    );
  }
  const show = showRef.current;
  const game = show.game;
  const n = game.riders.length;
  const target = game.target;
  const colorOf = (s: number) => PATH_COLORS[s % PATH_COLORS.length];

  // ---- layout ----
  const wrapRef = useRef<HTMLDivElement>(null);
  const avail = useElementWidth(wrapRef);
  const [viewH, setViewH] = useState(() => (typeof window !== 'undefined' ? window.innerHeight : 800));
  useEffect(() => {
    const measure = () => setViewH(window.innerHeight);
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const width = Math.floor(Math.min(avail, 760, Math.max(n * 112, 300)));
  const height = Math.round(Math.max(240, Math.min(440, viewH * 0.42)));
  const geom = useMemo(
    () => (n > 1 && width > 0 ? buildGeometry(game, width, height) : null),
    [game, n, width, height],
  );
  const geomRef = useLatest(geom);

  // ---- live state (the show object is the source of truth; this only triggers renders) ----
  const [, setTick] = useState(0);
  const [hitKey, setHitKey] = useState(0);
  /** Rider whose rail currently leads to the bet card (every rung crossed can change it) */
  const [heading, setHeading] = useState<number>(-1);
  const pathEls = useRef<(SVGPolylineElement | null)[]>([]);
  const tokenEls = useRef<(SVGGElement | null)[]>([]);
  const rungEls = useRef<(SVGLineElement | null)[]>([]);

  // per-frame state of the loop below
  const loop = useRef({
    lastPluck: 0,
    drumStop: null as (() => void) | null,
    drumSpeed: 1,
    crossed: new Array<number>(n).fill(0),
  });
  useEffect(() => () => loop.current.drumStop?.(), []);

  useGameLoop((dt, ts) => {
    const L = loop.current;
    const { crossed } = L;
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
        } else if (e.type === 'slow') {
          sound.playWhoosh();
          if (!reduced) startDrum();
        } else if (e.type === 'land') {
          L.drumStop?.();
          L.drumStop = null;
          setHitKey((k) => k + 1);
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

    // Draw every frame (also before the start) so a resize keeps paths right.
    const g = geomRef.current;
    if (g) {
      const f = show.progress;
      g.lanes.forEach((lane, s) => {
        const at = rideAt(lane, f);
        const pathEl = pathEls.current[s];
        if (pathEl) {
          pathEl.style.strokeDashoffset = `${lane.total - at.dist}`;
          // A round cap on a zero-length dash still paints a dot
          pathEl.style.visibility = at.dist > 0 ? 'visible' : 'hidden';
        }
        tokenEls.current[s]?.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
        while (crossed[s] < lane.crossings.length && lane.crossings[crossed[s]] <= f) {
          crossed[s]++;
          if (startedRef.current && ts - L.lastPluck > 70) {
            L.lastPluck = ts;
            sound.playPluck(0.3 + (s / Math.max(1, n - 1)) * 0.6, 0.035);
          }
        }
      });
      // after k crossings a rider is on the rail of path point 2k
      const now = game.lanes.findIndex((l, s) => l.path.points[2 * crossed[s]]?.col === game.betSlot);
      setHeading((h) => (h === now ? h : now));
      g.rungAt.forEach((at, i) => {
        const el = rungEls.current[i];
        if (el) el.dataset.on = f > 0 && at <= f ? '1' : '0';
      });
    }
  }, true);

  // ---- derived UI ----
  const stage = show.stage;
  const done = stage === 'done';
  const riding = stage === 'ride' || stage === 'slow';
  const dark = stage === 'slow' || (done && n > 1);
  const payer = game.lanes[game.payer];
  const headingName = heading >= 0 ? game.riders[heading]?.name : '';
  const colW = geom?.colW ?? 0;
  const roomy = colW >= 76;
  const nameSize = colW >= 52 ? 'text-xs' : 'text-[10px]';

  let banner: { key: string; text: string; sub: string; icon?: 'drum' | 'users' | 'spark'; tone: string };
  if (n <= 1) {
    banner = {
      key: 'solo',
      text: `${game.riders[0]?.name ?? ''} ${target}등`,
      sub: '혼자 참가',
      tone: 'text-amber-900',
    };
  } else if (done) {
    banner = {
      key: 'done',
      text: `${payer.participant.name} ${target}등 당첨`,
      sub: `${game.betSlot + 1}번 칸이 당첨 카드`,
      icon: 'spark',
      tone: 'text-rose-300',
    };
  } else if (stage === 'slow') {
    banner = {
      key: 'slow',
      text: '두근두근…',
      sub: `지금 당첨 칸 쪽: ${headingName}`,
      icon: 'drum',
      tone: 'text-yellow-300',
    };
  } else if (stage === 'ride') {
    banner = {
      key: 'ride',
      text: `${n}명 동시 출발!`,
      sub: '가로줄은 지나갈 때 나타납니다',
      icon: 'users',
      tone: 'text-amber-900',
    };
  } else {
    banner = {
      key: 'setup',
      text: `당첨 칸에 떨어지면 ${target}등 당첨`,
      sub: '가로줄은 가려져 있습니다',
      tone: 'text-amber-900',
    };
  }

  let danger: React.ReactNode = null;
  if (n > 1 && done) danger = <DangerPill locked label="당첨 확정:" name={payer.participant.name} />;
  else if (n > 1 && riding && headingName)
    danger = <DangerPill locked={false} pulse label="지금 당첨 칸 쪽:" name={headingName} />;
  else if (n > 1) danger = <DangerPill locked={false} label={`${target}등 당첨 후보`} name={`${n}명`} />;

  const laneByEnd = useMemo(() => {
    const m: number[] = new Array(n);
    game.lanes.forEach((l) => (m[l.end] = l.start));
    return m;
  }, [game, n]);
  // the heading rider (and the payer at the end) is drawn on top
  const tokenOrder = [...game.lanes].sort((a, b) => {
    const w = (s: number) => (s === (done ? game.payer : heading) ? 1 : 0);
    return w(a.start) - w(b.start);
  });

  return (
    <GameShell
      game={meta}
      count={count}
      goText={`${meta.startLabel}!`}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        <span className="text-xs font-semibold text-slate-500">
          {n}명 · 카드 {n}장
        </span>
      }
      danger={danger}
    >
      <div ref={wrapRef} className="w-full flex-1 flex flex-col items-center gap-3">
        {n <= 1 && game.riders[0] && (
          <div
            className="rounded-3xl border-2 border-amber-200 bg-white/95 px-8 py-6 flex flex-col items-center gap-2 text-center"
            aria-live="polite"
          >
            <MemberCharacter participant={game.riders[0]} size="md" showDust={false} mood="happy" />
            <div className="text-xl sm:text-2xl font-black text-amber-900">{banner.text}</div>
            <div className="text-sm font-bold text-slate-500">{banner.sub}</div>
          </div>
        )}
        {geom && (
          <div
            className={`relative rounded-3xl border-2 shadow-xs transition-colors duration-700 ${
              dark ? 'bg-slate-900 border-slate-700' : 'bg-white/95 border-amber-200'
            } ${hitKey ? 'animate-shake' : ''}`}
            style={{ width: geom.width + 4 }}
          >
            {/* banner */}
            <div className="h-14 sm:h-16 flex flex-col items-center justify-center px-2 text-center" aria-live="polite">
              <div
                key={banner.key}
                className={`animate-pop-in flex items-center gap-1.5 text-lg sm:text-3xl font-black leading-tight ${banner.tone}`}
              >
                {banner.icon === 'drum' && <Drum className="w-5 h-5 sm:w-7 sm:h-7" aria-hidden />}
                {banner.icon === 'users' && <Users className="w-5 h-5 sm:w-7 sm:h-7" aria-hidden />}
                {banner.icon === 'spark' && <Sparkles className="w-5 h-5 sm:w-7 sm:h-7" aria-hidden />}
                <span>{banner.text}</span>
              </div>
              <div
                className={`text-[11px] sm:text-sm font-bold leading-4 sm:leading-5 ${dark ? 'text-slate-300' : 'text-slate-500'}`}
              >
                {banner.sub}
              </div>
            </div>

            {/* riders on top of each rail */}
            <ol className="grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
              {game.riders.map((p, s) => {
                const paying = done && s === game.payer;
                const hot = riding && s === heading;
                return (
                  <li key={p.id} className="flex flex-col items-center min-w-0 px-0.5">
                    {roomy ? (
                      <div
                        className={`rounded-full transition-shadow ${hot ? 'ring-4 ring-rose-400/80 bg-rose-100' : ''}`}
                      >
                        <MemberCharacter
                          participant={p}
                          size="sm"
                          showDust={false}
                          isRunning={riding}
                          mood={paying ? 'shock' : done ? 'happy' : hot && stage === 'slow' ? 'sweat' : undefined}
                        />
                      </div>
                    ) : (
                      <span
                        className={`flex items-center justify-center rounded-full bg-white border-2 leading-none ${hot ? 'ring-2 ring-rose-400' : ''}`}
                        style={{
                          width: geom.tokenR * 2,
                          height: geom.tokenR * 2,
                          borderColor: colorOf(s),
                          fontSize: geom.tokenR * 1.1,
                        }}
                        aria-hidden
                      >
                        {emojiOf(p)}
                      </span>
                    )}
                    <span
                      className={`mt-0.5 max-w-full truncate font-bold rounded px-0.5 ${nameSize} ${
                        paying || hot ? 'bg-rose-600 text-white' : dark ? 'text-slate-100' : 'text-slate-800'
                      }`}
                      title={p.name}
                    >
                      {p.name}
                    </span>
                    <span
                      className="mt-0.5 h-1 rounded-full"
                      style={{ width: Math.min(28, colW * 0.6), backgroundColor: colorOf(s) }}
                      aria-hidden
                    />
                  </li>
                );
              })}
            </ol>

            <svg
              width={geom.width}
              height={geom.height}
              viewBox={`0 0 ${geom.width} ${geom.height}`}
              className="block ladder-svg"
              role="img"
              aria-label={`사다리 ${n}줄, 가로줄은 지나갈 때 보입니다`}
            >
              <style>{`
                .ladder-svg .rung { opacity: 0; transition: opacity 180ms; }
                .ladder-svg .rung[data-on='1'] { opacity: 1; }
              `}</style>
              {/* rails (the one above the bet card tinted) */}
              {game.riders.map((p, c) => (
                <line
                  key={`rail-${p.id}`}
                  x1={(c + 0.5) * colW}
                  x2={(c + 0.5) * colW}
                  y1={4}
                  y2={geom.height - 4}
                  stroke={c === game.betSlot ? (dark ? '#9F1239' : '#FDA4AF') : dark ? '#475569' : '#E7D7B8'}
                  strokeWidth={geom.strokeW + 1}
                  strokeLinecap="round"
                />
              ))}
              {/* rungs: hidden until a rider reaches them, so nobody can trace ahead */}
              {game.ladder.rungs.map((r, i) => {
                const y = PAD_Y + r.y * (geom.height - PAD_Y * 2);
                return (
                  <line
                    key={`rung-${i}`}
                    ref={(el) => {
                      rungEls.current[i] = el;
                    }}
                    className="rung"
                    data-on="0"
                    x1={(r.left + 0.5) * colW}
                    x2={(r.left + 1.5) * colW}
                    y1={y}
                    y2={y}
                    stroke={dark ? '#64748B' : '#D6BF94'}
                    strokeWidth={geom.strokeW * 2.2}
                    strokeLinecap="round"
                  />
                );
              })}
              {/* traced paths */}
              {geom.lanes.map((lane, s) => {
                const isPayer = done && s === game.payer;
                return (
                  <polyline
                    key={`path-${s}`}
                    ref={(el) => {
                      pathEls.current[s] = el;
                    }}
                    points={lane.pts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ')}
                    fill="none"
                    stroke={isPayer ? BET_COLOR : colorOf(s)}
                    strokeWidth={isPayer ? geom.strokeW * 1.8 : geom.strokeW}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeDasharray={lane.total}
                    strokeDashoffset={lane.total}
                    opacity={done && !isPayer ? 0.35 : 0.95}
                    style={{ transition: 'opacity 400ms', visibility: 'hidden' }}
                  />
                );
              })}
              {/* tokens riding the path tips */}
              {tokenOrder.map(({ start: s, participant }) => {
                const hot = (riding && s === heading) || (done && s === game.payer);
                return (
                  <g
                    key={`tok-${s}`}
                    ref={(el) => {
                      tokenEls.current[s] = el;
                    }}
                    transform={`translate(${(s + 0.5) * colW} ${PAD_Y})`}
                  >
                    {hot && (
                      <circle
                        r={geom.tokenR * 1.7}
                        fill={BET_COLOR}
                        opacity={0.25}
                        className={reduced ? undefined : 'animate-pulse'}
                      />
                    )}
                    <circle
                      r={geom.tokenR}
                      fill="#FFFFFF"
                      stroke={hot ? BET_COLOR : colorOf(s)}
                      strokeWidth={hot ? 3.5 : 2.5}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={geom.tokenR * 1.1}
                      style={{ fontFamily: '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif' }}
                    >
                      {emojiOf(participant)}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* face-up rank cards; the bet card is marked */}
            <ol
              className="grid gap-1 px-1 pt-2 pb-4 sm:pb-5"
              style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
            >
              {game.cards.map((rank, c) => {
                const bet = c === game.betSlot;
                const who = done ? game.lanes[laneByEnd[c]].participant : null;
                const label = `${c + 1}번 칸 ${rank}등${bet ? ' 당첨' : ''}${who ? ` ${who.name}` : ''}`;
                return (
                  <li key={c} className="flex justify-center min-w-0">
                    <div
                      role="img"
                      aria-label={label}
                      className={`w-full max-w-[76px] h-14 sm:h-16 rounded-xl flex flex-col items-center justify-center border-2 ${
                        bet
                          ? done
                            ? 'bg-rose-600 border-rose-700 text-white ring-4 ring-rose-300 animate-pop-in'
                            : `bg-rose-500 border-rose-300 text-white ${riding && !reduced ? 'animate-pulse' : ''}`
                          : dark
                            ? 'bg-slate-800 border-slate-600 text-slate-200'
                            : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      {bet && <span className="text-[10px] sm:text-xs font-black leading-none">당첨</span>}
                      <span
                        className={`${colW < 40 ? 'text-xs' : 'text-base sm:text-xl'} font-black leading-tight tabular-nums whitespace-nowrap`}
                      >
                        {rank}
                        {(colW >= 40 || rank < 10) && <span className="text-[10px] sm:text-xs font-bold">등</span>}
                      </span>
                      {who && (
                        <span className="text-xs leading-none" aria-hidden>
                          {emojiOf(who)}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    </GameShell>
  );
};
