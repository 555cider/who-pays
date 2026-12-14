import React, { useEffect, useRef, useState } from 'react';
import { CornerDownLeft, Flag, Layers, MousePointerClick, Plus, Swords, Undo2 } from 'lucide-react';
import { MEMBER_COLORS } from '../../data/roster';
import { STATION_XY } from '../../games/yut/engine';
import { prefersReducedMotion } from '../../utils/motion';
import { ARROWS } from '../shared/keyNav';
import { LastMoveMark } from '../shared/TurnParts';
import { useTwoTap } from '../shared/useTwoTap';
import type { Team } from '../types';
import { CENTER, FINISHED, HOME, RESULT_STEPS, type Move } from './engine';

type Pt = { x: number; y: number };

const BIG = new Set([0, 5, 10, 15, CENTER]);
/** Where a finishing stack leaves the board, and where a new piece comes from */
const EXIT: Pt = { x: 0.975, y: 0.975 };
/** Captured pieces fly off the left edge */
const OFF: Pt = { x: -0.06, y: 0.42 };
/** Piece size as a share of the board width */
const TOKEN = 7.5;
const RING = 13;
const ROSE = '#E11D48';

const STATION_NAME: Record<number, string> = { 5: '모', 10: '뒷모', [CENTER]: '방' };
/** Corner names over (under) the corner stations: 모 top right, 뒷모 top left, 찌모 bottom left */
const CORNER_NAMES = [
  { name: '모', x: STATION_XY[5].x, top: true },
  { name: '뒷모', x: STATION_XY[10].x, top: true },
  { name: '찌모', x: STATION_XY[15].x, top: false },
];

/**
 * Arrow keys on the board: the nearest landing spot or piece that way, by where it is drawn (spatial navigation alone
 * takes the arrows off the board or the wrong way along the board's lines). Nothing that way: → goes to the panel's
 * results (`data-key-panel`), ↑ goes on to spatial navigation (the top bar), ← and ↓ stay (nothing lies there).
 */
function onBoardArrow(e: React.KeyboardEvent<HTMLDivElement>) {
  const d = ARROWS[e.key];
  const from = document.activeElement;
  if (!d || e.altKey || e.ctrlKey || e.metaKey || !(from instanceof HTMLElement)) return;
  const center = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const o = center(from);
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of e.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled])')) {
    if (el === from) continue;
    const c = center(el);
    const along = (c.x - o.x) * d[0] + (c.y - o.y) * d[1];
    const across = Math.abs((c.x - o.x) * d[1] - (c.y - o.y) * d[0]);
    // Within about 60 degrees of the key's direction; straight ahead beats off to the side
    if (along < 4 || across > along * 1.8) continue;
    const score = along + across * 2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (!best && e.key === 'ArrowRight') best = document.querySelector<HTMLElement>('.board-frame [data-key-panel]');
  if (!best && e.key === 'ArrowUp') return;
  e.preventDefault();
  best?.focus();
}

export const ptOf = (s: number): Pt => (s === FINISHED ? EXIT : s === HOME ? STATION_XY[0] : STATION_XY[s]);

/** Moves that end on one destination, with the tag shown above its ring */
export interface Target {
  to: number;
  moves: Move[];
}

function tagOf(t: Target): { text: string; icon: React.ReactNode; hot: boolean } | null {
  const m = t.moves[0];
  const icon = 'w-3.5 h-3.5';
  if (m.captures.length)
    return {
      text: m.captures.length > 1 ? `잡기 ${m.captures.length}동` : '잡기',
      icon: <Swords className={icon} />,
      hot: true,
    };
  if (m.joins.length)
    return {
      text: `업기 ${m.joins.length + m.pieces.length}동`,
      icon: <Layers className={icon} />,
      hot: false,
    };
  if (STATION_NAME[t.to]) return { text: STATION_NAME[t.to], icon: <CornerDownLeft className={icon} />, hot: false };
  if (t.moves.every((mv) => mv.from === HOME)) return { text: '새 말', icon: <Plus className={icon} />, hot: false };
  if (RESULT_STEPS[m.result] < 0) return { text: '뒤로', icon: <Undo2 className={icon} />, hot: false };
  return null;
}

export interface Stack {
  key: string;
  team: number;
  pos: number;
  count: number;
}

export interface Flight {
  key: number;
  from: number;
  team: number;
  count: number;
}

export interface BoardPop {
  key: number;
  text: string;
  sub?: string;
  /** Station it points at; missing = the board centre */
  at?: number;
  /** 'nak': the throw fell off the mat, the sticks fly off the board */
  tone: 'capture' | 'result' | 'big' | 'nak';
}

/** The move just played: where it left from and where it landed (HOME / FINISHED leave that end unmarked) */
export interface LastMove {
  from: number;
  to: number;
}

const Disc: React.FC<{ color: string; count: number; last?: boolean }> = ({ color, count, last = false }) => (
  <>
    {Array.from({ length: count }, (_, k) => (
      <span
        key={k}
        className="absolute inset-0 rounded-full border-[3px] border-white"
        style={{
          background: color,
          transform: `translateY(${-k * 22}%)`,
          boxShadow: '0 2px 0 rgba(0,0,0,.25)',
        }}
      >
        {last && k === count - 1 && <LastMoveMark />}
      </span>
    ))}
    {count > 1 && (
      <span
        className="absolute -left-2 -top-3 min-w-5 h-5 px-1 rounded-full bg-slate-900 text-white text-[length:calc(var(--bu)*11)] font-black flex items-center justify-center"
        style={{ transform: `translateY(${-(count - 1) * 22}%)` }}
      >
        ×{count}
      </span>
    )}
  </>
);

/** Captured pieces thrown off the board along an arc */
const Flying: React.FC<{ f: Flight; color: string }> = ({ f, color }) => {
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    const a = ptOf(f.from);
    const ctrl = { x: (a.x + OFF.x) / 2, y: Math.min(a.y, OFF.y) - 0.25 };
    const reduce = prefersReducedMotion();
    const anims = refs.current.map((el, k) => {
      if (!el) return null;
      const frames: Keyframe[] = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * ctrl.x + t * t * OFF.x;
        const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * ctrl.y + t * t * OFF.y;
        frames.push({
          left: `${x * 100}%`,
          top: `${y * 100}%`,
          transform: `translate(-50%, -50%) rotate(${-t * 220}deg) scale(${1 + t * 0.2})`,
          opacity: t > 0.85 ? 0 : 1,
        });
      }
      return el.animate(reduce ? [frames[0], { ...frames[0], opacity: 0 }] : frames, {
        duration: reduce ? 600 : 1100,
        delay: k * 90,
        easing: 'cubic-bezier(.3,.1,.6,1)',
        fill: 'both',
      });
    });
    return () => anims.forEach((x) => x?.cancel());
  }, [f]);
  return (
    <>
      {Array.from({ length: f.count }, (_, k) => (
        <span
          key={k}
          ref={(el) => {
            refs.current[k] = el;
          }}
          className="absolute rounded-full border-[3px] border-white pointer-events-none"
          style={{
            width: `${TOKEN}%`,
            aspectRatio: '1',
            background: color,
            zIndex: 35,
            boxShadow: '0 4px 10px rgba(0,0,0,.25)',
          }}
        />
      ))}
    </>
  );
};

/** Directions (board units per 100%) and spins of the four sticks thrown off the mat on 낙 */
const NAK_FLY = [
  { x: -0.75, y: -0.55, r: -540 },
  { x: 0.8, y: -0.4, r: 470 },
  { x: -0.6, y: 0.75, r: 380 },
  { x: 0.7, y: 0.7, r: -430 },
];

/** 낙: the four sticks spring from the middle and fly past the board's edges (not under reduced motion) */
const NakSticks: React.FC = () => {
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const anims = refs.current.map((el, i) =>
      el?.animate(
        [
          { left: '50%', top: '50%', transform: 'translate(-50%, -50%) rotate(0deg)' },
          {
            left: `${50 + NAK_FLY[i].x * 100}%`,
            top: `${50 + NAK_FLY[i].y * 100}%`,
            transform: `translate(-50%, -50%) rotate(${NAK_FLY[i].r}deg)`,
          },
        ],
        { duration: 650, delay: i * 30, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' },
      ),
    );
    return () => anims.forEach((a) => a?.cancel());
  }, []);
  if (prefersReducedMotion()) return null;
  return (
    <>
      {NAK_FLY.map((_, i) => (
        <span
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className="absolute z-40 pointer-events-none rounded-full border-2 border-amber-900 bg-gradient-to-r from-amber-800 via-amber-600 to-amber-800"
          style={{ left: '50%', top: '50%', width: '3.2%', height: '13%' }}
          aria-hidden
        />
      ))}
    </>
  );
};

const PopCard: React.FC<{ p: BoardPop }> = ({ p }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduce = prefersReducedMotion();
    const rot = p.tone === 'result' ? 0 : p.tone === 'nak' ? -8 : -5;
    const anim = ref.current?.animate(
      reduce
        ? [{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: `translate(-50%, -50%) scale(.4) rotate(${rot * 2}deg)` },
            { opacity: 1, transform: `translate(-50%, -50%) scale(1.12) rotate(${rot}deg)`, offset: 0.15 },
            { opacity: 1, transform: `translate(-50%, -50%) scale(1) rotate(${rot}deg)`, offset: 0.75 },
            { opacity: 0, transform: `translate(-50%, -60%) scale(1) rotate(${rot}deg)` },
          ],
      { duration: p.tone === 'result' ? 900 : p.tone === 'nak' ? 1400 : 1700, easing: 'ease-out', fill: 'forwards' },
    );
    return () => anim?.cancel();
  }, [p]);
  const at = p.at === undefined ? { x: 0.5, y: 0.5 } : ptOf(p.at);
  const pos = p.at === undefined ? at : { x: Math.min(0.64, Math.max(0.36, at.x)), y: Math.max(0.14, at.y - 0.17) };
  if (p.tone === 'nak')
    return (
      <>
        <NakSticks />
        <div
          ref={ref}
          className="absolute z-40 pointer-events-none text-center text-rose-600 [text-shadow:0_3px_0_#fff,0_-3px_0_#fff,3px_0_0_#fff,-3px_0_0_#fff]"
          style={{ left: '50%', top: '50%', opacity: 0 }}
          aria-hidden
        >
          <div className="text-7xl sm:text-9xl font-black leading-none">{p.text}</div>
          {p.sub && <div className="mt-1 text-lg sm:text-2xl font-black text-slate-900">{p.sub}</div>}
        </div>
      </>
    );
  if (p.tone === 'result')
    return (
      <div
        ref={ref}
        className="absolute z-40 pointer-events-none text-6xl sm:text-8xl font-black text-slate-900 [text-shadow:0_3px_0_#fff,0_-3px_0_#fff,3px_0_0_#fff,-3px_0_0_#fff]"
        style={{ left: '50%', top: '50%', opacity: 0 }}
        aria-hidden
      >
        {p.text}
      </div>
    );
  return (
    <div
      ref={ref}
      className={`absolute z-40 pointer-events-none text-center rounded-2xl border-[3px] shadow-xl px-3 py-1 whitespace-nowrap ${
        p.tone === 'capture' ? 'border-rose-700 bg-rose-600 text-white' : 'border-slate-900 bg-slate-900 text-white'
      }`}
      style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, opacity: 0 }}
      aria-hidden
    >
      <div className="text-2xl sm:text-4xl font-black leading-tight">{p.text}</div>
      {p.sub && <div className="text-[length:calc(var(--bu)*11)] sm:text-xs font-bold opacity-90">{p.sub}</div>}
    </div>
  );
};

/** Lines and stations (viewBox 0..100), neutral */
const BoardArt: React.FC = React.memo(() => {
  const P = (s: number) => STATION_XY[s];
  const line = (a: number, b: number) => (
    <line x1={P(a).x * 100} y1={P(a).y * 100} x2={P(b).x * 100} y2={P(b).y * 100} />
  );
  return (
    <>
      <g stroke="#a3a3a3" strokeWidth={0.7} strokeLinecap="round">
        {line(0, 5)}
        {line(5, 10)}
        {line(10, 15)}
        {line(15, 0)}
        {line(5, 15)}
        {line(10, 0)}
      </g>
      {STATION_XY.map((p, s) => {
        const big = BIG.has(s);
        return (
          <g key={s}>
            <circle
              cx={p.x * 100}
              cy={p.y * 100}
              r={big ? 4.3 : 2.7}
              fill={s === 0 ? '#e5e5e5' : '#fff'}
              stroke="#737373"
              strokeWidth={big ? 0.8 : 0.55}
            />
            {big && <circle cx={p.x * 100} cy={p.y * 100} r={2.6} fill="none" stroke="#a3a3a3" strokeWidth={0.4} />}
          </g>
        );
      })}
    </>
  );
});

export const Board: React.FC<{
  teams: Team[];
  current: number;
  stacks: Stack[];
  /** The stack walking right now (drawn above the rest, eased between stations) */
  hop: Stack | null;
  targets: Target[];
  /** Stations of the current team's stacks that can move with the chosen result */
  movable: Set<number>;
  /** Stations of the stacks that could take a tapped shared destination */
  asking: Set<number>;
  /** The stack the player picked: its moves are the targets, and tapping another own stack lands there (업기) */
  focus: number | null;
  flight: Flight | null;
  pops: BoardPop[];
  /** Kept until the next move: a faint ring where it left, the last-move mark on the piece where it landed */
  last: LastMove | null;
  onTarget: (t: Target) => void;
  onStack: (station: number) => void;
}> = ({ teams, current, stacks, hop, targets, movable, asking, focus, flight, pops, last, onTarget, onStack }) => {
  const tc = MEMBER_COLORS[teams[current].color];
  const finish = targets.find((t) => t.to === FINISHED);
  const lines = targets.flatMap((t) => t.moves.map((m) => ({ t, m })));

  // a finger on a small ring previews the landing first; the ring is the target size
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { armed, press, reset, pointer } = useTwoTap(width ? (width * RING) / 100 : Infinity);
  const targetKey = targets.map((t) => `${t.to}:${t.moves.map((m) => `${m.use}/${m.from}`).join(',')}`).join('|');
  useEffect(() => {
    reset();
  }, [targetKey, reset]);
  // Escape or a tap on an empty spot drops the preview
  useEffect(() => {
    if (!armed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') reset();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [armed, reset]);
  const keyOf = (t: Target) => `t${t.to}`;
  const shown = targets.find((t) => keyOf(t) === armed);
  /** Where a player on keys starts (`data-key-home`): a capture if there is one, else the first spot */
  const home = targets.find((t) => t.moves[0].captures.length) ?? targets[0];
  const land = (t: Target, e: React.MouseEvent) => press(keyOf(t), () => onTarget(t), e);

  return (
    <div
      ref={boxRef}
      {...pointer}
      onKeyDown={onBoardArrow}
      // On pointer up, not click: React gives an element with onClick a click listener, and spatial navigation (a TV
      // remote) stops on any element that has one
      onPointerUp={(e) => {
        if (!(e.target as HTMLElement).closest('button')) reset();
      }}
      className="board-surface relative w-full aspect-square rounded-3xl bg-white border border-slate-300 shadow-sm overflow-hidden"
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden>
        <BoardArt />
        {last && last.from >= 0 && last.from !== last.to && !hop && (
          <circle
            cx={ptOf(last.from).x * 100}
            cy={ptOf(last.from).y * 100}
            // outside a big station's own ring too
            r={BIG.has(last.from) ? 5.8 : TOKEN / 2 + 0.6}
            fill="none"
            stroke="#64748b"
            strokeWidth={0.6}
            strokeDasharray="1.4 1.1"
            opacity={0.8}
          />
        )}
        {lines.map(({ t, m }, i) => {
          const hot = m.captures.length > 0;
          const on = shown === t;
          const pts = [m.from, ...m.path].map((s) => `${ptOf(s).x * 100},${ptOf(s).y * 100}`).join(' ');
          return (
            <polyline
              key={`${t.to}-${m.from}-${i}`}
              points={pts}
              fill="none"
              stroke={hot ? ROSE : tc.solid}
              strokeWidth={on ? 2 : hot ? 1.4 : 1}
              strokeDasharray={on ? undefined : '1.6 1.6'}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={shown && !on ? 0.2 : hot || on ? 1 : 0.6}
            />
          );
        })}
        {flight &&
          (() => {
            const a = ptOf(flight.from);
            const cx = (a.x + OFF.x) / 2;
            const cy = Math.min(a.y, OFF.y) - 0.25;
            return (
              <path
                key={flight.key}
                d={`M ${a.x * 100} ${a.y * 100} Q ${cx * 100} ${cy * 100} ${OFF.x * 100} ${OFF.y * 100}`}
                fill="none"
                stroke={MEMBER_COLORS[teams[flight.team].color].solid}
                strokeWidth={0.8}
                strokeDasharray="1.2 1.8"
                opacity={0.7}
              />
            );
          })()}
      </svg>

      {/* Corner names centred over their stations, in the margin above (below) the station circle */}
      {CORNER_NAMES.map((c) => (
        <span
          key={c.name}
          className="absolute -translate-x-1/2 text-sm leading-none font-black text-slate-500 pointer-events-none"
          style={{ left: `${c.x * 100}%`, ...(c.top ? { top: '0.8%' } : { bottom: '0.8%' }) }}
        >
          {c.name}
        </span>
      ))}
      {finish ? (
        // Above the pieces (z 32 and their 44px finger areas): a piece on 참먹이 must not cover 도착
        <button
          type="button"
          onClick={(e) => land(finish, e)}
          data-key-home={finish === home || undefined}
          title={`도착 · ${finish.moves[0].pieces.length}동 들어옴`}
          className={`absolute z-[35] flex items-center gap-1 px-2 py-1 rounded-lg border-[3px] font-black text-xs sm:text-sm cursor-pointer ${
            shown === finish ? 'border-solid' : 'border-dashed bg-white hover:bg-slate-50'
          }`}
          style={{
            right: '1%',
            bottom: '1%',
            borderColor: tc.solid,
            color: tc.ink,
            background: shown === finish ? tc.soft : undefined,
          }}
        >
          <Flag className="w-3.5 h-3.5" />
          도착
        </button>
      ) : (
        <span
          className="absolute flex items-center gap-1 px-1.5 rounded-md bg-slate-800 text-white text-[length:calc(var(--bu)*10)] sm:text-[length:calc(var(--bu)*11)] leading-4 sm:leading-5 font-black"
          style={{ right: '1.2%', bottom: '0.8%' }}
        >
          <Flag className="w-3 h-3" />
          출발·도착
        </span>
      )}

      {targets
        .filter((t) => t.to !== FINISHED)
        .map((t) => {
          const d = ptOf(t.to);
          const tag = tagOf(t);
          const col = tag?.hot ? ROSE : tc.solid;
          const above = d.y > 0.2;
          const on = shown === t;
          return (
            <React.Fragment key={keyOf(t)}>
              <button
                type="button"
                onClick={(e) => land(t, e)}
                data-key-home={t === home || undefined}
                title={`${tag ? `${tag.text} · ` : ''}${t.moves[0].path.length}칸 이동`}
                className={`absolute rounded-full border-[3px] cursor-pointer ${on ? 'border-solid' : 'border-dashed hover:bg-black/5'}`}
                style={{
                  left: `${d.x * 100}%`,
                  top: `${d.y * 100}%`,
                  width: `${RING}%`,
                  aspectRatio: '1',
                  transform: 'translate(-50%,-50%)',
                  borderColor: col,
                  background: on ? `${col}40` : undefined,
                  zIndex: 30,
                }}
              />
              {(tag || on) && (
                <span
                  className="absolute inline-flex items-center gap-1 rounded-full text-white font-black whitespace-nowrap shadow text-[length:calc(var(--bu)*10)] px-1.5 py-0.5 sm:text-xs sm:px-2 sm:py-1 pointer-events-none"
                  style={{
                    left: `${d.x * 100}%`,
                    top: `${(above ? d.y - RING / 200 : d.y + RING / 200) * 100}%`,
                    // near a side the tag leans inward so the board edge does not cut it
                    transform: `translate(${d.x > 0.75 ? 'calc(-100% + 1.5em)' : d.x < 0.25 ? '-1.5em' : '-50%'}, ${above ? 'calc(-100% - 2px)' : '2px'})`,
                    background: col,
                    zIndex: 33,
                  }}
                >
                  {on ? (
                    <>
                      <MousePointerClick className="w-3.5 h-3.5" />
                      다시 누르면 이동
                    </>
                  ) : (
                    <>
                      {tag!.icon}
                      {tag!.text}
                    </>
                  )}
                </span>
              )}
            </React.Fragment>
          );
        })}

      {[...stacks, ...(hop ? [hop] : [])].map((st) => {
        const p = ptOf(st.pos);
        const c = MEMBER_COLORS[teams[st.team].color];
        const own = st.team === current && st !== hop;
        const can = own && movable.has(st.pos);
        const ask = own && asking.has(st.pos);
        const isHop = st === hop;
        const dim = !isHop && movable.size > 0 && !can && !targets.some((t) => t.to === st.pos);
        // own pieces sit above the rings: a tap picks the piece, or lands the picked one here (업기)
        const landing =
          can && !ask && focus !== null && focus !== st.pos ? targets.find((t) => t.to === st.pos) : undefined;
        const name = `${teams[st.team].name} ${st.count > 1 ? `${st.count}동(업힘)` : '말'}`;
        return (
          <button
            key={st.key}
            type="button"
            disabled={!can}
            onClick={(e) => (landing ? land(landing, e) : onStack(st.pos))}
            data-key-ask={ask || undefined}
            title={
              landing ? `업기 · 고른 말을 ${name} 위로` : focus === st.pos ? `${name} · 다시 누르면 선택 해제` : name
            }
            className={`absolute ${can ? 'cursor-pointer' : 'cursor-default'}`}
            style={{
              left: `${p.x * 100}%`,
              top: `${p.y * 100}%`,
              width: `${TOKEN}%`,
              aspectRatio: '1',
              transform: `translate(-50%,-50%) scale(${isHop ? 1.2 : 1})`,
              zIndex: isHop ? 34 : can ? 32 : 20,
              opacity: dim ? 0.5 : isHop && st.pos === FINISHED ? 0 : 1,
              transition: isHop ? 'left 140ms ease-out, top 140ms ease-out, opacity 300ms' : undefined,
            }}
          >
            <span
              className={`relative block w-full h-full rounded-full ${ask ? 'animate-pulse' : ''}`}
              style={
                can || isHop
                  ? { outline: `${focus === st.pos && can ? 5 : 3}px solid ${c.solid}`, outlineOffset: 3 }
                  : undefined
              }
            >
              <Disc color={c.solid} count={st.count} last={!isHop && !!last && last.to === st.pos} />
            </span>
            {/* Fingers get at least 44px around a small piece; the piece itself keeps its size */}
            <span
              className="absolute left-1/2 top-1/2 w-full h-full min-w-[44px] min-h-[44px] -translate-x-1/2 -translate-y-1/2 rounded-full"
              aria-hidden
            />
          </button>
        );
      })}

      {flight && <Flying f={flight} color={MEMBER_COLORS[teams[flight.team].color].solid} />}
      {pops.map((p) => (
        <PopCard key={p.key} p={p} />
      ))}
    </div>
  );
};
