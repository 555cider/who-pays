import React, { memo, useId } from 'react';

/**
 * The night market every game is played in: sky, distant stalls, string lights and a pool of light on the ground.
 * Drawn once per game and never re-rendered; only the bulbs twinkle (opacity), so it costs a TV box next to nothing.
 * The ground starts at `HORIZON` of the stage height: games stand their characters below it.
 */

export interface StageTheme {
  /** Sky, top to horizon */
  sky: [string, string, string];
  /** Ground, horizon to bottom */
  ground: [string, string];
  /** Light pooled on the ground */
  glow: string;
  /** Awning colors of the stalls, left to right */
  awnings: [string, string, string, string];
}

/** How tense the stage is: `tense` reddens the edges, `final` dims all but the middle, `win` floods it with light */
export type StageMood = 'calm' | 'tense' | 'final' | 'win';

/** Share of the stage height above the ground */
export const HORIZON = 0.36;

const W = 1600;
const H = 900;
const GROUND = H * HORIZON;
const WARM = '#FFD27A';

/** Deterministic scatter, so the sky is the same on every visit */
const rnd = (i: number) => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const Stall: React.FC<{ x: number; w: number; base: number; color: string; dim?: number }> = ({
  x,
  w,
  base,
  color,
  dim = 0,
}) => {
  const h = w * 0.62;
  const top = base - h;
  const n = 6;
  // the awning widens from its top edge to its hem
  const topAt = (i: number) => x + w * 0.06 + (i * w * 0.88) / n;
  const hemAt = (i: number) => x - w * 0.02 + (i * w * 1.04) / n;
  const hem = top + h * 0.26;
  const scallop = (w * 1.04) / n;
  return (
    <g opacity={1 - dim}>
      <rect x={x + w * 0.06} y={top + h * 0.2} width={w * 0.88} height={h * 0.55} fill="#5A2E14" />
      <rect x={x + w * 0.06} y={top + h * 0.2} width={w * 0.88} height={h * 0.55} fill={WARM} opacity={0.62} />
      <circle cx={x + w * 0.5} cy={top + h * 0.5} r={h * 0.07} fill="#FFF3CF" />
      <rect x={x} y={top + h * 0.68} width={w} height={h * 0.32} rx={4} fill="#2A1730" />
      <rect x={x} y={top + h * 0.68} width={w} height={h * 0.06} fill={WARM} opacity={0.55} />
      <rect x={x + w * 0.03} y={top + h * 0.2} width={w * 0.03} height={h * 0.5} fill="#1B1026" />
      <rect x={x + w * 0.94} y={top + h * 0.2} width={w * 0.03} height={h * 0.5} fill="#1B1026" />
      {Array.from({ length: n }, (_, i) => (
        <path
          key={i}
          d={`M${topAt(i)} ${top} H${topAt(i + 1)} L${hemAt(i + 1)} ${hem} a${scallop / 2} ${scallop * 0.4} 0 0 1 ${-scallop} 0 Z`}
          fill={i % 2 ? '#E9DCC3' : color}
        />
      ))}
    </g>
  );
};

/** Two sagging wires across the sky: height, sag, bulbs, bulb size, where the first span starts */
const WIRES = [
  { y: 40, sag: 64, n: 18, r: 6, shift: 0 },
  { y: 96, sag: 44, n: 24, r: 4, shift: 0.5 },
];
const SPANS = 3;
const wireY = (w: (typeof WIRES)[number], t: number) => {
  const u = (t * SPANS + w.shift) % 1;
  return w.y + w.sag * 4 * u * (1 - u);
};
const wirePath = (w: (typeof WIRES)[number]) =>
  Array.from({ length: 97 }, (_, i) => `${i ? 'L' : 'M'}${(i / 96) * W} ${wireY(w, i / 96).toFixed(1)}`).join('');

const SVG = {
  viewBox: `0 0 ${W} ${H}`,
  preserveAspectRatio: 'xMidYMid slice',
  'aria-hidden': true,
  focusable: 'false',
} as const;

/**
 * The bulbs, in three groups twinkling out of step. Each group is a layer of its own (`stage-bulb`, stage.css): inside
 * the scene's SVG their opacity would repaint the whole sky every frame.
 */
const Bulbs: React.FC = memo(() => {
  const glow = `bulb${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return [0, 1, 2].map((group) => (
    <svg key={group} {...SVG} className={`stage-bulb stage-bulb-${group} absolute inset-0 w-full h-full`}>
      <radialGradient id={`${glow}${group}`}>
        <stop offset="0" stopColor={WARM} stopOpacity="0.75" />
        <stop offset="1" stopColor={WARM} stopOpacity="0" />
      </radialGradient>
      {WIRES.flatMap((w, k) =>
        Array.from({ length: w.n }, (_, i) => {
          if (i % 3 !== group) return null;
          const t = (i + 0.5) / w.n;
          const y = wireY(w, t) + w.r;
          return (
            <g key={`${k}-${i}`}>
              <circle cx={t * W} cy={y} r={w.r * 3.4} fill={`url(#${glow}${group})`} />
              <circle cx={t * W} cy={y} r={w.r} fill="#FFF1C4" />
            </g>
          );
        }),
      )}
    </svg>
  ));
});

const Scene: React.FC<{ theme: StageTheme }> = memo(({ theme }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (k: string) => `${k}${uid}`;
  const { sky, ground, glow, awnings } = theme;
  return (
    <svg {...SVG} className="absolute inset-0 w-full h-full">
      <defs>
        <linearGradient id={id('sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky[0]} />
          <stop offset="0.6" stopColor={sky[1]} />
          <stop offset="1" stopColor={sky[2]} />
        </linearGradient>
        <linearGradient id={id('gr')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={ground[0]} />
          <stop offset="1" stopColor={ground[1]} />
        </linearGradient>
        <radialGradient id={id('pool')}>
          <stop offset="0" stopColor={glow} stopOpacity="0.55" />
          <stop offset="0.55" stopColor={glow} stopOpacity="0.2" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={W} height={GROUND + 2} fill={`url(#${id('sky')})`} />
      {Array.from({ length: 42 }, (_, i) => (
        <circle
          key={i}
          cx={rnd(i) * W}
          cy={rnd(i + 60) * GROUND * 0.7}
          r={0.8 + rnd(i + 120) * 1.5}
          fill="#FFF7E0"
          opacity={0.25 + rnd(i + 180) * 0.5}
        />
      ))}
      {/* roofs far behind the stalls */}
      <path
        d={`M0 ${GROUND} V${GROUND - 92} L90 ${GROUND - 128} L180 ${GROUND - 92} H250 V${GROUND - 60} H390 L470 ${GROUND - 110} L560 ${GROUND - 60} H720 V${GROUND - 84} H860 V${GROUND - 60} H990 L1080 ${GROUND - 120} L1170 ${GROUND - 60} H1290 V${GROUND - 96} L1400 ${GROUND - 140} L1510 ${GROUND - 96} H1600 V${GROUND} Z`}
        fill="#0B0716"
        opacity={0.45}
      />
      <rect y={GROUND} width={W} height={H - GROUND} fill={`url(#${id('gr')})`} />
      <Stall x={30} w={250} base={GROUND + 16} color={awnings[0]} />
      <Stall x={370} w={185} base={GROUND + 5} color={awnings[1]} dim={0.25} />
      <Stall x={1010} w={185} base={GROUND + 5} color={awnings[2]} dim={0.25} />
      <Stall x={1310} w={250} base={GROUND + 16} color={awnings[3]} />
      <ellipse cx={W / 2} cy={H * 0.7} rx={W * 0.56} ry={H * 0.42} fill={`url(#${id('pool')})`} />
      {WIRES.map((w) => (
        <path key={w.y} d={wirePath(w)} fill="none" stroke="#0B0716" strokeWidth={3} opacity={0.8} />
      ))}
    </svg>
  );
});

/** Fills the stage behind the game; `mood` fades a colored light over it */
export const StageBackdrop: React.FC<{ theme: StageTheme; mood: StageMood }> = ({ theme, mood }) => (
  <div className="stage-backdrop absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
    <Scene theme={theme} />
    <Bulbs />
    <div className="stage-mood stage-mood-tense" data-on={mood === 'tense' || undefined} />
    <div className="stage-mood stage-mood-final" data-on={mood === 'final' || undefined} />
    <div className="stage-mood stage-mood-win" data-on={mood === 'win' || undefined} />
  </div>
);
