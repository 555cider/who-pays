import React, { useId } from 'react';
import { CENTER, RESULT_LABEL, STATION_XY } from './engine';
import { MAT_EDGE, SHORTCUTS, YutFieldView, project } from './view';

/** Striped cloth (색동) along the mat's near and far edges */
const STRIPES = ['#D6453D', '#F0B63A', '#2E8B5E', '#2C5FA8', '#F2E8D5', '#D9628F'];
/** The five big stations, in the five traditional colors */
const BIG: Record<number, { label: string; fill: string; ink: string }> = {
  0: { label: '출발', fill: '#D6453D', ink: '#FFF6E0' },
  5: { label: RESULT_LABEL.mo, fill: '#2C5FA8', ink: '#FFF6E0' },
  10: { label: '뒷모', fill: '#2E8B5E', ink: '#FFF6E0' },
  15: { label: '찌모', fill: '#3B3350', ink: '#FFF6E0' },
  [CENTER]: { label: '방', fill: '#F0B63A', ink: '#4A2508' },
};

/** The straw mat with the board on it, in field pixels */
export const YutMat: React.FC<{
  view: YutFieldView;
  routeRef: (i: number, el: SVGGElement | null) => void;
}> = React.memo(({ view, routeRef }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const at = (u: number, v: number) => {
    const p = project(view, u, v);
    return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  };
  const quad = (u1: number, v1: number, u2: number, v2: number) =>
    `M${at(u1, v1)} L${at(u2, v1)} L${at(u2, v2)} L${at(u1, v2)} Z`;
  /** A straight band between two stations, as wide on the ground at both ends */
  const band = (a: number, b: number, half: number) => {
    const p = STATION_XY[a];
    const q = STATION_XY[b];
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    const nx = (-(q.y - p.y) / d) * half;
    const ny = ((q.x - p.x) / d) * half;
    return `M${at(p.x + nx, p.y + ny)} L${at(q.x + nx, q.y + ny)} L${at(q.x - nx, q.y - ny)} L${at(p.x - nx, p.y - ny)} Z`;
  };
  const disc = (s: number, r: number) => {
    const p = STATION_XY[s];
    return `${Array.from({ length: 28 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2;
      return `${i ? 'L' : 'M'}${at(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r)}`;
    }).join('')}Z`;
  };
  const E = MAT_EDGE;
  /** Cloth width on the sides, stripe depth at the near and far edge */
  const SIDE = E + 0.02;
  const HEM = 0.045;
  const thick = view.h * 0.022;
  const near = project(view, 0.5, 1 - E);
  const stripes = 48;
  const stripeAt = (i: number) => E + ((1 - 2 * E) * i) / stripes;
  const font = Math.max(11, view.h * 0.034);

  return (
    <svg
      viewBox={`0 0 ${view.w} ${view.h}`}
      className="absolute inset-0 w-full h-full overflow-visible"
      aria-hidden
      focusable="false"
    >
      <defs>
        <linearGradient id={`straw${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#C2934F" />
          <stop offset="1" stopColor="#E6BE7A" />
        </linearGradient>
        <radialGradient id={`lamp${uid}`} cx="0.5" cy="0.55" r="0.6">
          <stop offset="0" stopColor="#FFF0C4" stopOpacity="0.75" />
          <stop offset="0.6" stopColor="#FFE3A0" stopOpacity="0.25" />
          <stop offset="1" stopColor="#5A2E12" stopOpacity="0.3" />
        </radialGradient>
      </defs>

      {/* ground shadow, then the mat's thickness at the near edge */}
      <path d={quad(E, E, 1 - E, 1 - E)} fill="#000" opacity={0.35} transform={`translate(0 ${thick * 1.8})`} />
      <path
        d={`M${at(E, 1 - E)} L${at(1 - E, 1 - E)} l0 ${thick} L${project(view, E, 1 - E).x} ${near.y + thick} Z`}
        fill="#6E3F1B"
      />
      <path d={quad(E, E, 1 - E, 1 - E)} fill="#7A2130" />
      <path d={quad(SIDE, E, 1 - SIDE, 1 - E)} fill={`url(#straw${uid})`} />

      {/* weave: rows of straw bound by a few warp cords */}
      <g fill="none" stroke="#8A5722">
        {Array.from({ length: 58 }, (_, i) => {
          const v = HEM + ((1 - 2 * HEM) * (i + 0.5)) / 58;
          const { s } = project(view, 0, v);
          return (
            <path
              key={i}
              d={`M${at(SIDE, v)} L${at(1 - SIDE, v)}`}
              strokeWidth={1.6 * s}
              strokeDasharray={`${15 * s} ${5 * s}`}
              strokeDashoffset={i % 2 ? 10 * s : 0}
              opacity={0.34}
            />
          );
        })}
        {Array.from({ length: 11 }, (_, i) => {
          const u = SIDE + ((1 - 2 * SIDE) * (i + 0.5)) / 11;
          return <path key={i} d={`M${at(u, HEM)} L${at(u, 1 - HEM)}`} strokeWidth={2.4} opacity={0.26} />;
        })}
      </g>
      {Array.from({ length: stripes }, (_, i) => (
        <React.Fragment key={i}>
          <path d={quad(stripeAt(i), E, stripeAt(i + 1) + 0.0005, HEM)} fill={STRIPES[i % STRIPES.length]} />
          <path d={quad(stripeAt(i), 1 - HEM, stripeAt(i + 1) + 0.0005, 1 - E)} fill={STRIPES[i % STRIPES.length]} />
        </React.Fragment>
      ))}
      <path d={quad(E, E, 1 - E, 1 - E)} fill={`url(#lamp${uid})`} />

      {/* paths: ink around the board, red on the shortcuts */}
      {[
        [0, 5],
        [5, 10],
        [10, 15],
        [15, 0],
      ].map(([a, b]) => (
        <path key={a} d={band(a, b, 0.0065)} fill="#55290D" />
      ))}
      {[
        [5, 15],
        [10, 0],
      ].map(([a, b]) => (
        <path key={a} d={band(a, b, 0.0065)} fill="#B4401F" />
      ))}

      {/* a shortcut lights up for the piece that can take it */}
      {SHORTCUTS.map((route, i) => (
        <g
          key={i}
          ref={(el) => routeRef(i, el)}
          style={{ opacity: 0, transition: 'opacity 0.25s' }}
          data-route={route[0]}
        >
          <path d={band(route[0], route[route.length - 1], 0.034)} fill="#FFD84D" opacity={0.45} />
          <path d={band(route[0], route[route.length - 1], 0.019)} fill="#FFE98A" opacity={0.85} />
          <path d={band(route[0], route[route.length - 1], 0.008)} fill="#FFFDF0" />
        </g>
      ))}

      {STATION_XY.map((p, s) => {
        const big = BIG[s];
        const c = project(view, p.x, p.y);
        const r = big ? 0.056 : 0.034;
        const lift = view.h * 0.009 * c.s;
        return (
          <g key={s}>
            <path d={disc(s, r)} fill="#4A2208" transform={`translate(0 ${lift})`} />
            <path d={disc(s, r)} fill={big ? '#FFE9BE' : '#8C4F1F'} />
            <path d={disc(s, r * (big ? 0.86 : 0.78))} fill={big ? big.fill : '#FFF1D0'} />
            {big && (
              <text
                x={c.x}
                y={c.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={s === 0 ? Math.max(11, font * 0.86) : font}
                fontWeight={900}
                fill={big.ink}
              >
                {s === 0 && view.w > 600 ? '출발·도착' : big.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
});
