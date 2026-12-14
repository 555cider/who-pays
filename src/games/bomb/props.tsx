import React, { memo, useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../../utils/motion';
import type { Scene } from './layout';

/** Plank seams, closer together towards the far edge */
const SEAMS = [-100, -80, -58, -34, -8, 20, 50, 80, 112];
const PLANKS = ['#D9974F', '#C9853F', '#E0A25B', '#CC8A45', '#DB9A53', '#C58140', '#E2A660', '#D0904A'];

/** The round wooden platform with a red mat in the middle, its top `px` × `py` */
export const Platform: React.FC<{ scene: Scene }> = memo(({ scene: { cx, cy, px, py, depth } }) => {
  const d = (depth / py) * 100;
  return (
    <svg
      viewBox="-110 -110 220 260"
      preserveAspectRatio="none"
      className="absolute overflow-visible"
      style={{ left: cx - px * 1.1, top: cy - py * 1.1, width: px * 2.2, height: py * 2.6, zIndex: 10 }}
      aria-hidden
    >
      <defs>
        <clipPath id="bomb-top">
          <circle r="97" />
        </clipPath>
        <radialGradient id="bomb-shine" cx="0.5" cy="0.45" r="0.6">
          <stop offset="0" stopColor="#FFE9B8" stopOpacity="0.55" />
          <stop offset="0.7" stopColor="#FFE9B8" stopOpacity="0" />
          <stop offset="1" stopColor="#3B1408" stopOpacity="0.4" />
        </radialGradient>
        <radialGradient id="bomb-mat" cx="0.5" cy="0.45" r="0.6">
          <stop offset="0" stopColor="#A3222F" />
          <stop offset="1" stopColor="#5C0F22" />
        </radialGradient>
        <linearGradient id="bomb-side" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3A1A0D" />
          <stop offset="0.5" stopColor="#8A4C22" />
          <stop offset="1" stopColor="#3A1A0D" />
        </linearGradient>
      </defs>
      {/* shadow on the ground, then the side boards */}
      <ellipse cy={d + 8} rx="108" ry="100" fill="#000" opacity="0.35" />
      <path d={`M-100 0 V${d} A100 100 0 0 0 100 ${d} V0 Z`} fill="url(#bomb-side)" />
      {Array.from({ length: 15 }, (_, i) => {
        const a = ((i + 1) / 16) * Math.PI;
        const x = -Math.cos(a) * 100;
        const y = Math.sin(a) * 100;
        return <line key={i} x1={x} y1={y} x2={x} y2={y + d} stroke="#2B1108" strokeWidth="0.7" opacity="0.7" />;
      })}
      <circle r="100" fill="#6B3414" />
      <g clipPath="url(#bomb-top)">
        {PLANKS.map((c, i) => (
          <rect key={i} x="-100" y={SEAMS[i]} width="200" height={SEAMS[i + 1] - SEAMS[i]} fill={c} />
        ))}
        {SEAMS.slice(1, -1).map((y, i) => (
          <g key={y}>
            <line x1="-100" x2="100" y1={y} y2={y} stroke="#7A4319" strokeWidth="1.1" opacity="0.75" />
            <line
              x1={-62 + ((i * 47) % 120)}
              x2={-62 + ((i * 47) % 120)}
              y1={y}
              y2={SEAMS[i + 2]}
              stroke="#7A4319"
              strokeWidth="0.6"
              opacity="0.6"
            />
          </g>
        ))}
        <circle r="97" fill="url(#bomb-shine)" />
      </g>
      <circle r="97" fill="none" stroke="#F3C07A" strokeWidth="1.4" opacity="0.8" />
      <circle r="60" fill="#2B0A12" opacity="0.35" cy="2.5" />
      <circle r="60" fill="url(#bomb-mat)" />
      <circle r="57.5" fill="none" stroke="#F5B942" strokeWidth="1.6" />
      <circle r="53.5" fill="none" stroke="#F5B942" strokeWidth="2.4" strokeDasharray="1.5 5.5" opacity="0.75" />
    </svg>
  );
});

/** The fuse runs from the cap to its free end along this curve */
const FUSE = [
  [57, 33],
  [60, 10],
  [84, 6],
  [91, 22],
] as const;
function fuseAt(t: number) {
  const u = 1 - t;
  const f = (k: 0 | 1) =>
    u * u * u * FUSE[0][k] + 3 * u * u * t * FUSE[1][k] + 3 * u * t * t * FUSE[2][k] + t * t * t * FUSE[3][k];
  return { x: f(0), y: f(1) };
}
const fusePath = (to: number, from = 0) =>
  Array.from({ length: 13 }, (_, i) => {
    const p = fuseAt(from + (i / 12) * (to - from));
    return `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  }).join('');

/** Sparks spitting off the burning tip: direction (radians, 0 = right), reach (% of the flame box), delay (ms) */
const SPITS = Array.from({ length: 7 }, (_, i) => ({
  a: -Math.PI * 0.95 + (i / 6) * Math.PI * 1.3 + (i % 2) * 0.2,
  r: 70 + ((i * 37) % 5) * 14,
  delay: i * 70,
}));

/** Sparks flying off the fuse's tip in a loop (transform and opacity only) */
const Spits: React.FC = memo(() => {
  const els = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const anims = SPITS.map((s, i) =>
      els.current[i]?.animate(
        [
          { opacity: 1, transform: 'translate(0, 0) scale(1)' },
          {
            opacity: 0,
            transform: `translate(${Math.cos(s.a) * s.r}%, ${Math.sin(s.a) * s.r + 30}%) scale(0.3)`,
          },
        ],
        { duration: 480, delay: s.delay, iterations: Infinity, easing: 'ease-out' },
      ),
    );
    return () => anims.forEach((a) => a?.cancel());
  }, []);
  return (
    <>
      {SPITS.map((s, i) => (
        <div
          key={i}
          ref={(el) => {
            els.current[i] = el;
          }}
          className="absolute rounded-full bg-amber-200"
          style={{ left: '44%', top: '44%', width: '12%', height: '12%', opacity: 0 }}
        />
      ))}
    </>
  );
});

/**
 * The cartoon bomb, filling a square box. `heat` (0..1, in steps: it redraws) burns the fuse down, reddens the shell
 * and takes the face from a smirk to a scream. The flame flickers through `flameRef` (transform only).
 */
export const BombArt: React.FC<{ heat: number; lit: boolean; flameRef: React.Ref<HTMLDivElement> }> = memo(
  ({ heat, lit, flameRef }) => {
    // a stub is always left: the fuse never shows how long it really has
    const left = 1 - heat * 0.78;
    const tip = fuseAt(left);
    const face = heat > 0.72 ? 'scream' : heat > 0.35 ? 'angry' : 'smirk';
    return (
      <>
        <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden>
          <defs>
            <radialGradient id="bomb-shell" cx="0.34" cy="0.28" r="0.85">
              <stop offset="0" stopColor="#8A86B8" />
              <stop offset="0.35" stopColor="#443F66" />
              <stop offset="1" stopColor="#14101F" />
            </radialGradient>
            <radialGradient id="bomb-hot" cx="0.5" cy="0.62" r="0.6">
              <stop offset="0" stopColor="#FFB020" />
              <stop offset="0.55" stopColor="#F4371F" />
              <stop offset="1" stopColor="#8E0F1C" />
            </radialGradient>
          </defs>
          <path d={fusePath(left)} fill="none" stroke="#2A1608" strokeWidth="7" strokeLinecap="round" />
          <path d={fusePath(left)} fill="none" stroke="#E8C48A" strokeWidth="3.6" strokeLinecap="round" />
          {lit && (
            <path
              d={fusePath(left, Math.max(0, left - 0.14))}
              fill="none"
              stroke="#FF7A1A"
              strokeWidth="3.6"
              strokeLinecap="round"
            />
          )}
          <rect x="44" y="20" width="23" height="14" rx="3.5" fill="#6D678F" stroke="#0E0A18" strokeWidth="2.4" />
          <circle cx="50" cy="60" r="37" fill="url(#bomb-shell)" stroke="#0E0A18" strokeWidth="2.6" />
          <circle cx="50" cy="60" r="35.6" fill="url(#bomb-hot)" opacity={Math.min(0.95, heat * 1.05)} />
          <path d="M20 66 A31 31 0 0 0 66 88" fill="none" stroke="#FF9D5C" strokeWidth="2.6" opacity="0.5" />
          <ellipse cx="34" cy="38" rx="9" ry="5.5" fill="#fff" opacity="0.65" transform="rotate(-35 34 38)" />
          {face === 'scream' ? (
            <>
              <circle cx="37" cy="57" r="9.5" fill="#fff" stroke="#0E0A18" strokeWidth="1.6" />
              <circle cx="64" cy="57" r="9.5" fill="#fff" stroke="#0E0A18" strokeWidth="1.6" />
              <circle cx="37" cy="57" r="2.8" fill="#0E0A18" />
              <circle cx="64" cy="57" r="2.8" fill="#0E0A18" />
              <path d="M25 41 L44 47 M76 41 L57 47" stroke="#0E0A18" strokeWidth="4.4" strokeLinecap="round" />
              <path
                d="M36 74 Q50 68 65 74 Q66 91 50.500 91 Q35 91 36 74 Z"
                fill="#3B0712"
                stroke="#0E0A18"
                strokeWidth="1.8"
              />
              <path d="M39 74.500 Q50 70.500 62 74.500 L60.500 78 Q50 75 40.500 78 Z" fill="#fff" />
            </>
          ) : (
            <>
              <ellipse cx="37" cy="58" rx="7.5" ry="8.5" fill="#fff" />
              <ellipse cx="63" cy="58" rx="7.5" ry="8.5" fill="#fff" />
              <circle cx="39" cy="60" r="3.9" fill="#0E0A18" />
              <circle cx="61" cy="60" r="3.9" fill="#0E0A18" />
              <circle cx="40.300" cy="58.400" r="1.3" fill="#fff" />
              <circle cx="62.300" cy="58.400" r="1.3" fill="#fff" />
              <path
                d={face === 'angry' ? 'M26 44 L46 52 M74 44 L54 52' : 'M27 49 L46 50.500 M73 44 L55 50'}
                stroke="#FFD27A"
                strokeWidth="4"
                strokeLinecap="round"
              />
              {face === 'angry' ? (
                <>
                  <path d="M36 74 H64 Q62 85 50 85 Q38 85 36 74 Z" fill="#fff" />
                  <path d="M43 74 V83 M50 74 V85 M57 74 V83" stroke="#0E0A18" strokeWidth="1.5" />
                </>
              ) : (
                <path d="M38 74 Q52 84 65 71" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" />
              )}
            </>
          )}
        </svg>
        {lit && (
          <div
            className="absolute"
            style={{ left: `${tip.x - 21}%`, top: `${tip.y - 25}%`, width: '42%', height: '42%' }}
            aria-hidden
          >
            <div ref={flameRef} className="w-full h-full">
              <svg viewBox="-50 -50 100 100" className="w-full h-full overflow-visible">
                <path
                  d="M0 -48 L9 -19 L34 -34 L20 -9 L48 0 L20 9 L34 34 L9 19 L0 48 L-9 19 L-34 34 L-20 9 L-48 0 L-20 -9 L-34 -34 L-9 -19 Z"
                  fill="#FF8A1F"
                />
                <circle r="20" fill="#FFD84A" />
                <circle r="10" fill="#FFFBE6" />
              </svg>
            </div>
            <Spits />
          </div>
        )}
      </>
    );
  },
);

/** The big fuse across the mat: where it starts and ends (px), and its wave */
export interface Rope {
  w: number;
  h: number;
  x0: number;
  x1: number;
  yAt: (x: number) => number;
}

export function ropeOf(w: number, h: number): Rope {
  const x0 = h * 0.35;
  const x1 = w - h * 1.02;
  const wave = h * 2.4;
  return { w, h, x0, x1, yAt: (x) => h * 0.5 + h * 0.1 * Math.sin(((x - x0) / wave) * Math.PI * 2) };
}

/** Parts of the big fuse the frame loop moves: the unburnt rope (cut from the left by `cover`/`inner`) and the spark */
export interface RopeEls {
  cover: HTMLDivElement | null;
  inner: HTMLDivElement | null;
  spark: HTMLDivElement | null;
  flame: HTMLDivElement | null;
}

/**
 * A long burning fuse with a small bomb at its right end. The loop slides `cover` right and `inner` back by the
 * burnt length (transform only), so the rope left of the spark shows as ash.
 */
export const FuseRope: React.FC<{ rope: Rope; els: RopeEls }> = memo(({ rope, els }) => {
  const { w, h, x0, x1, yAt } = rope;
  const pts: string[] = [];
  for (let x = x0; x < x1; x += 4) pts.push(`${x.toFixed(1)} ${yAt(x).toFixed(1)}`);
  pts.push(`${x1.toFixed(1)} ${yAt(x1).toFixed(1)}`);
  const d = `M${pts.join('L')}`;
  const bx = w - h * 0.5;
  const by = h * 0.55;
  const br = h * 0.44;
  return (
    <div className="relative" style={{ width: w, height: h }} aria-hidden>
      <svg width={w} height={h} className="absolute inset-0 overflow-visible">
        {/* ash left behind the spark */}
        <path d={d} fill="none" stroke="#1E1219" strokeWidth={h * 0.2} strokeLinecap="round" opacity="0.75" />
        <path
          d={d}
          fill="none"
          stroke="#6E5A63"
          strokeWidth={h * 0.08}
          strokeLinecap="round"
          strokeDasharray={`${h * 0.18} ${h * 0.14}`}
        />
      </svg>
      <div ref={(el) => void (els.cover = el)} className="absolute inset-0 overflow-hidden">
        <div ref={(el) => void (els.inner = el)} className="absolute inset-0">
          <svg width={w} height={h} className="absolute inset-0">
            <path d={d} fill="none" stroke="#2A1608" strokeWidth={h * 0.44} strokeLinecap="round" />
            <path d={d} fill="none" stroke="#E8C48A" strokeWidth={h * 0.31} strokeLinecap="round" />
            <path
              d={d}
              fill="none"
              stroke="#B2793D"
              strokeWidth={h * 0.31}
              strokeDasharray={`${h * 0.07} ${h * 0.15}`}
            />
            <path
              d={d}
              fill="none"
              stroke="#FFF1D2"
              strokeWidth={h * 0.05}
              opacity="0.6"
              transform={`translate(0 ${-h * 0.05})`}
            />
          </svg>
        </div>
      </div>
      {/* the small bomb the fuse runs into */}
      <svg width={w} height={h} className="absolute inset-0 overflow-visible">
        <defs>
          <radialGradient id="bomb-rope-shell" cx="0.34" cy="0.28" r="0.85">
            <stop offset="0" stopColor="#8A86B8" />
            <stop offset="0.35" stopColor="#443F66" />
            <stop offset="1" stopColor="#14101F" />
          </radialGradient>
        </defs>
        <rect
          x={bx - br * 1.15}
          y={by - br * 0.55}
          width={br * 0.6}
          height={br * 0.75}
          rx={br * 0.12}
          fill="#6D678F"
          stroke="#0E0A18"
          strokeWidth={h * 0.05}
        />
        <circle cx={bx} cy={by} r={br} fill="url(#bomb-rope-shell)" stroke="#0E0A18" strokeWidth={h * 0.06} />
        <ellipse cx={bx - br * 0.38} cy={by - br * 0.4} rx={br * 0.24} ry={br * 0.14} fill="#fff" opacity="0.6" />
      </svg>
      <div ref={(el) => void (els.spark = el)} className="absolute left-0 top-0 w-0 h-0 opacity-0">
        <div
          className="absolute rounded-full"
          style={{
            width: h * 1.9,
            height: h * 1.9,
            left: -h * 0.95,
            top: -h * 0.95,
            background: 'radial-gradient(closest-side, rgba(255, 190, 70, 0.85), rgba(255, 80, 30, 0))',
          }}
        />
        <div className="absolute" style={{ width: h * 1.2, height: h * 1.2, left: -h * 0.6, top: -h * 0.6 }}>
          <div ref={(el) => void (els.flame = el)} className="w-full h-full">
            <svg viewBox="-50 -50 100 100" className="w-full h-full overflow-visible">
              <path
                d="M0 -48 L9 -19 L34 -34 L20 -9 L48 0 L20 9 L34 34 L9 19 L0 48 L-9 19 L-34 34 L-20 9 L-48 0 L-20 -9 L-34 -34 L-9 -19 Z"
                fill="#FF8A1F"
              />
              <circle r="20" fill="#FFD84A" />
              <circle r="10" fill="#FFFBE6" />
            </svg>
          </div>
          <Spits />
        </div>
      </div>
    </div>
  );
});

/** Soot over a sprite's 100 × 100 box, with smoke curling off the head */
export const Soot: React.FC = memo(() => (
  <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden>
    <g fill="#17111D">
      <ellipse cx="33" cy="40" rx="9" ry="5" opacity="0.6" transform="rotate(-24 33 40)" />
      <ellipse cx="66" cy="66" rx="10" ry="5" opacity="0.6" transform="rotate(18 66 66)" />
      <ellipse cx="38" cy="72" rx="6" ry="3.4" opacity="0.55" />
      <ellipse cx="63" cy="33" rx="6" ry="3.6" opacity="0.5" transform="rotate(28 63 33)" />
    </g>
    <g fill="none" stroke="#D8D0E2" strokeWidth="3.6" strokeLinecap="round" opacity="0.75">
      <path d="M34 8 q-7 -8 0 -15 t0 -15" />
      <path d="M51 3 q-8 -9 0 -17 t0 -17" />
      <path d="M68 8 q-7 -8 0 -15 t0 -15" />
    </g>
  </svg>
));

const star = (points: number, outer: number, inner: number, turn = 0) =>
  Array.from({ length: points * 2 }, (_, i) => {
    const a = (i / (points * 2)) * Math.PI * 2 + turn;
    const r = i % 2 ? inner : outer * (i % 4 ? 0.82 : 1);
    return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  }).join('') + 'Z';
const BURST = [star(14, 100, 62), star(13, 78, 48, 0.2), star(11, 54, 32, 0.4)];

/** Smoke puffs of a blast: angle, reach and size as shares of the blast's size, delay (ms) */
const PUFFS = Array.from({ length: 12 }, (_, i) => ({
  a: (i / 12) * Math.PI * 2 + (i % 3) * 0.2,
  r: i % 2 ? 1.25 : 0.75,
  s: 0.75 + ((i * 7) % 5) * 0.13,
  delay: (i % 4) * 60,
}));

/** A blast at (x, y): a starburst, then smoke rolling over the field. `big` = the deciding one */
export const Blast: React.FC<{ x: number; y: number; size: number; big: boolean }> = ({ x, y, size, big }) => {
  const burst = useRef<HTMLDivElement>(null);
  const puffs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const reduce = prefersReducedMotion();
    const anims: (Animation | undefined)[] = [];
    anims.push(
      burst.current?.animate(
        reduce
          ? [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }]
          : [
              { opacity: 1, transform: 'scale(0.15) rotate(-30deg)' },
              { opacity: 1, transform: 'scale(1.15) rotate(6deg)', offset: 0.16 },
              { opacity: 1, transform: 'scale(1) rotate(0deg)', offset: 0.55 },
              { opacity: 0, transform: 'scale(1.35) rotate(0deg)' },
            ],
        { duration: big ? 1150 : 700, easing: 'ease-out', fill: 'forwards' },
      ),
    );
    if (!reduce)
      PUFFS.forEach((p, i) => {
        const dx = Math.cos(p.a) * p.r * size;
        const dy = Math.sin(p.a) * p.r * size * 0.7;
        anims.push(
          puffs.current[i]?.animate(
            [
              { opacity: 0, transform: 'translate(0, 0) scale(0.2)' },
              { opacity: 0.95, transform: `translate(${dx * 0.55}px, ${dy * 0.55}px) scale(0.9)`, offset: 0.25 },
              { opacity: 0, transform: `translate(${dx}px, ${dy - size * 0.35}px) scale(1.5)` },
            ],
            { duration: big ? 2300 : 1200, delay: p.delay, easing: 'ease-out', fill: 'both' },
          ),
        );
      });
    return () => anims.forEach((a) => a?.cancel());
    // plays once where it went off
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="absolute w-0 h-0 pointer-events-none" style={{ left: x, top: y, zIndex: 34 }} aria-hidden>
      {PUFFS.map((p, i) => (
        <div
          key={i}
          ref={(el) => {
            puffs.current[i] = el;
          }}
          className="absolute rounded-full"
          style={{
            width: size * p.s,
            height: size * p.s,
            left: (-size * p.s) / 2,
            top: (-size * p.s) / 2,
            opacity: 0,
            background: `radial-gradient(circle at 40% 35%, ${i % 3 ? '#8B7F98' : '#C9A28A'}, #3D3350 62%, rgba(61,51,80,0) 72%)`,
          }}
        />
      ))}
      <div
        ref={burst}
        className="absolute"
        style={{ width: size * 1.7, height: size * 1.7, left: -size * 0.85, top: -size * 0.85, opacity: 0 }}
      >
        <svg viewBox="-100 -100 200 200" className="w-full h-full overflow-visible">
          <path d={BURST[0]} fill="#E11D2E" stroke="#3B0712" strokeWidth="3" strokeLinejoin="round" />
          <path d={BURST[1]} fill="#FF8A1F" />
          <path d={BURST[2]} fill="#FFE45C" />
          <text
            y="17"
            textAnchor="middle"
            fontSize="48"
            fontWeight="900"
            fill="#FFFFFF"
            stroke="#3B0712"
            strokeWidth="9"
            strokeLinejoin="round"
            paintOrder="stroke"
          >
            펑!
          </text>
        </svg>
      </div>
    </div>
  );
};
