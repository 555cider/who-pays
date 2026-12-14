import React from 'react';
import type { Hand } from './engine';

/**
 * The duel's hands: the characters' white gloves grown big, pointing right, with a sleeve in the member's color that
 * runs back (past the box) to the body. Box 170×160; `GloveDefs` holds the shared shading.
 */

const INK = '#2B1D33';
const FILL = 'url(#rps-glove)';

/** A finger: a thick rounded line with an ink edge */
type Finger = [x1: number, y1: number, x2: number, y2: number, width: number];

const Fingers: React.FC<{ list: Finger[] }> = ({ list }) => (
  <>
    {list.map(([x1, y1, x2, y2, w], i) => (
      // a hair off level: a flat line has no box for the gradient in some engines
      <g key={i} strokeLinecap="round">
        <line x1={x1} y1={y1} x2={x2} y2={y2 + 0.01} stroke={INK} strokeWidth={w + 11} />
        <line x1={x1} y1={y1} x2={x2} y2={y2 + 0.01} stroke={FILL} strokeWidth={w} />
        <line
          x1={x1 + (x2 - x1) * 0.55}
          y1={y1 + (y2 - y1) * 0.55 - w * 0.24}
          x2={x2 - 1}
          y2={y2 - w * 0.24}
          stroke="#fff"
          strokeWidth={w * 0.2}
        />
      </g>
    ))}
  </>
);

/** Palm: its ink edge goes under the fingers, its fill over their roots */
const PALM = 'M72 46 Q74 30 96 29 L120 30 Q134 32 134 48 L134 112 Q134 130 118 132 L94 132 Q74 131 72 114 Z';
const PalmEdge = () => <path d={PALM} fill={INK} stroke={INK} strokeWidth="11" strokeLinejoin="round" />;
const PalmFill = () => <path d={PALM} fill={FILL} />;

const SHAPES: Record<Hand, React.ReactNode> = {
  rock: (
    <>
      <PalmEdge />
      <PalmFill />
      <Fingers
        list={[
          [128, 125, 158, 124, 22],
          [124, 100, 170, 99, 25],
          [124, 73, 174, 72, 26],
          [124, 46, 166, 45, 25],
        ]}
      />
      <path d="M78 46 L128 34 L126 128 L80 120 Z" fill={FILL} />
      <Fingers list={[[96, 46, 142, 62, 25]]} />
      <path d="M84 40 Q86 35 96 33 L104 52 L88 62 Z" fill="#fff" />
    </>
  ),
  scissors: (
    <>
      <PalmEdge />
      <Fingers
        list={[
          [114, 62, 188, 26, 26],
          [114, 78, 194, 84, 26],
        ]}
      />
      <PalmFill />
      <Fingers
        list={[
          [120, 124, 146, 123, 22],
          [118, 102, 154, 102, 24],
          [92, 72, 136, 96, 24],
        ]}
      />
      <path d="M80 62 Q86 50 100 54 L98 78 L84 80 Z" fill="#fff" />
    </>
  ),
  paper: (
    <>
      <PalmEdge />
      <Fingers
        list={[
          [96, 52, 112, 14, 24],
          [116, 122, 176, 140, 22],
          [118, 102, 192, 110, 25],
          [118, 78, 197, 76, 26],
          [116, 54, 186, 40, 25],
        ]}
      />
      <PalmFill />
      <path d="M92 66 Q112 78 110 108" fill="none" stroke="#AEB8DC" strokeWidth="5" strokeLinecap="round" />
    </>
  ),
};

export const Glove: React.FC<{ hand: Hand; color: string; soft: string; sleeve?: boolean }> = React.memo(
  ({ hand, color, soft, sleeve = true }) => (
    <svg viewBox="40 0 170 160" className="block w-full h-full overflow-visible" aria-hidden>
      {sleeve && (
        <>
          <path d="M-46 64 Q10 56 66 54 V108 Q10 106 -46 100 Z" fill={color} stroke={INK} strokeWidth="6" />
          <path d="M-43 90 Q10 95 63 95 V105 Q10 103 -43 97 Z" fill={INK} opacity="0.2" />
        </>
      )}
      <rect x="50" y="45" width="28" height="72" rx="11" fill={soft} stroke={INK} strokeWidth="6" />
      <rect x="61" y="49" width="6" height="64" rx="3" fill={color} />
      {SHAPES[hand]}
    </svg>
  ),
);

/** Shared paint of the gloves and the bursts, once per field */
export const GloveDefs: React.FC = () => (
  <svg width="0" height="0" className="absolute" aria-hidden>
    <defs>
      <linearGradient id="rps-glove" gradientUnits="userSpaceOnUse" x1="0" y1="10" x2="0" y2="150">
        <stop offset="0" stopColor="#FFFFFF" />
        <stop offset="0.5" stopColor="#F4F6FF" />
        <stop offset="1" stopColor="#C3CBEA" />
      </linearGradient>
    </defs>
  </svg>
);

/** Spiky comic star with `n` points; every other point is shorter */
const star = (n: number, outer: number, inner: number) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? inner : outer * (i % 4 ? 0.78 : 1);
    const a = (Math.PI * i) / n - Math.PI / 2;
    return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
  }).join(' ');
const STAR_L = star(12, 100, 62);
const STAR_M = star(12, 78, 46);
const STAR_S = star(12, 54, 30);
const BURST = {
  win: ['#F59E0B', '#FDE047', '#FFFBE6'],
  draw: ['#DC2626', '#FB923C', '#FEF08A'],
} as const;

/** Behind the winning hand (`win`) or where two equal hands clash (`draw`, with sparks flying off) */
export const Burst: React.FC<{ kind: keyof typeof BURST }> = ({ kind }) => {
  const [l, m, s] = BURST[kind];
  return (
    <svg viewBox="-100 -100 200 200" className="block w-full h-full overflow-visible" aria-hidden>
      <polygon points={STAR_L} fill={l} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <polygon points={STAR_M} fill={m} />
      <polygon points={STAR_S} fill={s} />
      {kind === 'draw' &&
        Array.from({ length: 8 }, (_, i) => (
          <path
            key={i}
            d="M0 -98 L7 -112 L0 -130 L-7 -112 Z"
            fill={i % 2 ? '#FDE047' : '#FB923C'}
            transform={`rotate(${i * 45 + 22})`}
          />
        ))}
    </svg>
  );
};
