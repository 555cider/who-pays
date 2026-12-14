import React, { memo } from 'react';
import { CupKind } from './engine';

/** Paint shared by every cup; one copy per screen */
export const CupsDefs: React.FC = memo(() => (
  <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
    <defs>
      <clipPath id="cups-body">
        <path d="M21 9 L6 104 A44 11 0 0 0 94 104 L79 9 A29 6.5 0 0 0 21 9 Z" />
      </clipPath>
      <linearGradient id="cups-shade" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#3b0414" stopOpacity="0.62" />
        <stop offset="0.2" stopColor="#3b0414" stopOpacity="0.1" />
        <stop offset="0.32" stopColor="#fff" stopOpacity="0.42" />
        <stop offset="0.44" stopColor="#fff" stopOpacity="0" />
        <stop offset="0.72" stopColor="#3b0414" stopOpacity="0.12" />
        <stop offset="1" stopColor="#3b0414" stopOpacity="0.7" />
      </linearGradient>
      <linearGradient id="cups-rim" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#b98a5c" />
        <stop offset="0.3" stopColor="#fffaf0" />
        <stop offset="0.7" stopColor="#f3dfc0" />
        <stop offset="1" stopColor="#a87545" />
      </linearGradient>
      <radialGradient id="cups-top" cx="0.4" cy="0.4" r="0.7">
        <stop offset="0" stopColor="#fff6e4" />
        <stop offset="1" stopColor="#d9b88c" />
      </radialGradient>
      <radialGradient id="cups-inside" cx="0.5" cy="0.35" r="0.65">
        <stop offset="0" stopColor="#3a1a12" />
        <stop offset="1" stopColor="#8a5a3a" />
      </radialGradient>
      <linearGradient id="cups-gold" x1="0" x2="1" y1="0" y2="0.25">
        <stop offset="0" stopColor="#b45309" />
        <stop offset="0.3" stopColor="#fff3b0" />
        <stop offset="0.55" stopColor="#fbbf24" />
        <stop offset="1" stopColor="#92400e" />
      </linearGradient>
      <linearGradient id="cups-slime" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stopColor="#d9f99d" />
        <stop offset="0.45" stopColor="#84cc16" />
        <stop offset="1" stopColor="#3f6212" />
      </linearGradient>
      <linearGradient id="cups-water" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor="#0284c7" />
        <stop offset="0.35" stopColor="#bae6fd" />
        <stop offset="1" stopColor="#0369a1" />
      </linearGradient>
      <radialGradient id="cups-glow">
        <stop offset="0" stopColor="#fff7d1" stopOpacity="0.95" />
        <stop offset="0.35" stopColor="#ffd76a" stopOpacity="0.6" />
        <stop offset="1" stopColor="#ffb020" stopOpacity="0" />
      </radialGradient>
    </defs>
  </svg>
));

/** Seven stripes fanning out from the cup's narrow top to its rim */
const STRIPES = Array.from({ length: 4 }, (_, i) => {
  const at = (k: number, y: number) => (y ? 4 + (k * 92) / 7 : 20 + (k * 60) / 7);
  const k = i * 2;
  return `M${at(k, 0)} 0 H${at(k + 1, 0)} L${at(k + 1, 1)} 118 H${at(k, 1)} Z`;
}).join(' ');

/** Upside-down striped paper cup of the stall; `open` shows its mouth (lifted), `upright` turns its number for a cup stood on its base */
export const CupShell: React.FC<{ badge: string; open?: boolean; upright?: boolean }> = memo(
  ({ badge, open, upright }) => (
    <svg viewBox="0 0 100 116" className="block w-full h-full overflow-visible" aria-hidden focusable="false">
      <g clipPath="url(#cups-body)">
        <rect width="100" height="118" fill="#fff4de" />
        <path d={STRIPES} fill="#e11d48" />
        <path d="M0 84 Q50 99 100 84 V92 Q50 107 0 92 Z" fill="#fbbf24" />
        <rect width="100" height="118" fill="url(#cups-shade)" />
      </g>
      <ellipse cx="50" cy="9" rx="29" ry="6.5" fill="#c99a68" />
      <ellipse cx="50" cy="8.4" rx="25" ry="5" fill="url(#cups-top)" />
      <path d="M6 103 A44 11 0 0 0 94 103" fill="none" stroke="#7c4a24" strokeWidth="7.5" strokeLinecap="round" />
      <path d="M6 102 A44 11 0 0 0 94 102" fill="none" stroke="url(#cups-rim)" strokeWidth="6" strokeLinecap="round" />
      {open && (
        <>
          <ellipse cx="50" cy="103" rx="44" ry="11.5" fill="url(#cups-inside)" />
          <ellipse cx="50" cy="103" rx="44" ry="11.5" fill="none" stroke="url(#cups-rim)" strokeWidth="5" />
        </>
      )}
      <circle cx="50" cy="55" r="21" fill="#7c2d12" opacity="0.35" />
      <circle cx="50" cy="53" r="20.5" fill="#fffaf0" stroke="#f59e0b" strokeWidth="3" />
      <text
        x="50"
        y="64"
        transform={upright ? 'rotate(180 50 53)' : undefined}
        textAnchor="middle"
        fontSize="31"
        fontWeight="900"
        fill="#9f1239"
        style={{ fontFamily: 'inherit' }}
      >
        {badge}
      </text>
    </svg>
  ),
);

export type Content = 'gross' | 'gold' | 'water' | 'empty';

/** What sits under a lifted cup */
export function contentOf(special: boolean, kind: CupKind): Content {
  if (special) return kind === 'out' ? 'gross' : 'gold';
  return kind === 'out' ? 'water' : 'empty';
}

const STAR = 'M50 22 l5 10.5 11.5 1.4 -8.5 7.9 2.2 11.4 -10.2 -5.6 -10.2 5.6 2.2 -11.4 -8.5 -7.9 11.5 -1.4 Z';

/** Drawn on a 100 × 110 box whose floor (y 100) is the table under the cup */
export const UnderCup: React.FC<{ content: Content }> = memo(({ content }) => (
  <svg viewBox="0 0 100 110" className="block w-full h-full overflow-visible" aria-hidden focusable="false">
    {content === 'gold' && (
      <>
        <ellipse cx="50" cy="101" rx="34" ry="7" fill="#3b1d0a" opacity="0.45" />
        <path d="M22 16 Q0 14 6 36 Q12 54 34 52" fill="none" stroke="#b45309" strokeWidth="9" />
        <path d="M78 16 Q100 14 94 36 Q88 54 66 52" fill="none" stroke="#b45309" strokeWidth="9" />
        <path d="M22 16 Q0 14 6 36 Q12 54 34 52" fill="none" stroke="#fcd34d" strokeWidth="4" />
        <path d="M78 16 Q100 14 94 36 Q88 54 66 52" fill="none" stroke="#f59e0b" strokeWidth="4" />
        <path d="M43 62 H57 L60 84 H40 Z" fill="url(#cups-gold)" />
        <path d="M18 8 H82 Q84 58 50 68 Q16 58 18 8 Z" fill="url(#cups-gold)" stroke="#92400e" strokeWidth="2" />
        <ellipse cx="50" cy="8" rx="32" ry="6" fill="#fde68a" stroke="#92400e" strokeWidth="2" />
        <ellipse cx="50" cy="9" rx="26" ry="3.6" fill="#b45309" />
        <path d={STAR} fill="#fffbeb" stroke="#b45309" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M28 82 H72 L76 100 Q50 107 24 100 Z" fill="url(#cups-gold)" stroke="#92400e" strokeWidth="2" />
      </>
    )}
    {content === 'gross' && (
      <>
        <ellipse cx="50" cy="99" rx="50" ry="10" fill="#1a2e05" opacity="0.5" />
        <path
          d="M4 96 Q2 84 18 82 Q16 44 34 34 Q40 14 54 20 Q66 24 66 36 Q86 44 82 80 Q98 84 96 96 Q50 110 4 96 Z"
          fill="url(#cups-slime)"
          stroke="#365314"
          strokeWidth="2.5"
        />
        <path
          d="M30 44 Q26 58 28 70"
          stroke="#f7fee7"
          strokeWidth="5"
          strokeLinecap="round"
          fill="none"
          opacity="0.75"
        />
        <circle cx="41" cy="54" r="8" fill="#fff" />
        <circle cx="61" cy="54" r="8" fill="#fff" />
        <circle cx="42" cy="56" r="3.6" fill="#1a2e05" />
        <circle cx="60" cy="56" r="3.6" fill="#1a2e05" />
        <path d="M36 74 Q51 64 66 74" stroke="#1a2e05" strokeWidth="4" fill="none" strokeLinecap="round" />
        <path
          d="M30 24 q6 -9 0 -18 M50 12 q6 -9 0 -18 M70 24 q6 -9 0 -18"
          stroke="#bef264"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
      </>
    )}
    {content === 'water' && (
      <>
        <ellipse cx="50" cy="100" rx="30" ry="6.5" fill="#3b1d0a" opacity="0.4" />
        <path d="M22 30 H78 L70 97 Q50 104 30 97 Z" fill="#e0f2fe" opacity="0.4" />
        <path d="M24 46 Q50 53 76 46 L70 96 Q50 103 30 96 Z" fill="url(#cups-water)" opacity="0.9" />
        <ellipse cx="50" cy="46" rx="26" ry="4.6" fill="#e0f2fe" />
        <path
          d="M22 30 L30 97 Q50 104 70 97 L78 30"
          fill="none"
          stroke="#f0f9ff"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <ellipse cx="50" cy="30" rx="28" ry="5" fill="none" stroke="#f0f9ff" strokeWidth="3" />
        <path d="M34 54 L38 88" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.8" />
      </>
    )}
    {content === 'empty' && (
      // only the wet ring of the cup and a puff of dust
      <>
        <ellipse cx="50" cy="96" rx="43" ry="10" fill="#2a1206" opacity="0.35" />
        <ellipse cx="50" cy="96" rx="41" ry="9" fill="none" stroke="#fff1d6" strokeWidth="2.5" opacity="0.6" />
        <g fill="#f5e6cf" stroke="#b99a76" strokeWidth="2">
          <path d="M20 90 a11 11 0 0 1 4 -21 a14 14 0 0 1 26 -7 a13 13 0 0 1 24 6 a11 11 0 0 1 4 22 Q50 99 20 90 Z" />
        </g>
        <path
          d="M40 74 l5 5 m0 -5 l-5 5 M55 74 l5 5 m0 -5 l-5 5"
          stroke="#6b4a2e"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path d="M44 88 q6 -5 12 0" stroke="#6b4a2e" strokeWidth="2.8" fill="none" strokeLinecap="round" />
      </>
    )}
  </svg>
));

const RAYS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6;
  const p = (da: number) => `${(Math.cos(a + da) * 100).toFixed(1)} ${(Math.sin(a + da) * 100).toFixed(1)}`;
  return `M0 0 L${p(-0.11)} L${p(0.11)} Z`;
}).join(' ');

const LIGHT = { gold: '#FFE08A', lime: '#BEF264' };
export type Light = keyof typeof LIGHT;

/** Rays over the counter from under the special cup, `size` across and centered on the parent's origin */
export const Burst: React.FC<{ size: number; light: Light }> = memo(({ size, light }) => (
  <div className="cups-burst absolute" style={{ left: -size / 2, top: -size / 2, width: size, height: size }}>
    <svg viewBox="-100 -100 200 200" className="cups-rays block w-full h-full" aria-hidden focusable="false">
      <defs>
        <radialGradient id="cups-ray" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="100">
          <stop offset="0" stopColor={LIGHT[light]} stopOpacity="1" />
          <stop offset="1" stopColor={LIGHT[light]} stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={RAYS} fill="url(#cups-ray)" />
      <circle r="66" fill="url(#cups-ray)" />
    </svg>
  </div>
));

/** The same light rising into the sky behind the players: `w` wide at the counter, standing on the parent's origin */
export const Beam: React.FC<{ w: number; h: number; light: Light }> = memo(({ w, h, light }) => (
  <div
    className="cups-beam absolute"
    style={{
      left: -w,
      bottom: 0,
      width: w * 2,
      height: h,
      background: `linear-gradient(to top, ${LIGHT[light]}d9, ${LIGHT[light]}00)`,
      clipPath: 'polygon(0 0, 100% 0, 72% 100%, 28% 100%)',
    }}
  />
));

/**
 * The stall's wooden counter in perspective: its planks run to a vanishing point behind the players. It runs past the
 * field on every side (under the standings, off the screen), so no edge of it shows.
 */
export const Counter: React.FC<{ w: number; h: number; backY: number; frontY: number }> = memo(
  ({ w, h, backY, frontY }) => {
    const L = -w * 0.14;
    const R = w * 1.5;
    const B = h + 1000;
    const vx = w / 2;
    const vy = backY - h * 0.55;
    const k = (frontY - vy) / (backY - vy);
    const plank = h * 0.17;
    const lip = h * 0.035;
    const first = Math.floor((L - vx) / plank) - 1;
    const count = Math.ceil((R - L) / plank) + 3;
    const planks = Array.from({ length: count }, (_, i) => first + i);
    const flag = h * 0.12;
    const flags = Array.from({ length: Math.ceil((R - L) / flag) + 1 }, (_, i) => L + i * flag);
    return (
      <svg
        viewBox={`${L} ${backY - 20} ${R - L} ${B - backY + 20}`}
        className="absolute pointer-events-none"
        style={{ left: L, top: backY - 20, width: R - L, height: B - backY + 20, maxWidth: 'none' }}
        aria-hidden
        focusable="false"
      >
        <defs>
          <linearGradient id="cups-wood" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#8a4b22" />
            <stop offset="1" stopColor="#d08a48" />
          </linearGradient>
          <radialGradient
            id="cups-pool"
            gradientUnits="userSpaceOnUse"
            cx="0"
            cy="0"
            r="1"
            gradientTransform={`translate(${w / 2} ${(backY + frontY) / 2}) scale(${w * 0.62} ${h * 0.36})`}
          >
            <stop offset="0" stopColor="#ffe7b0" stopOpacity="0.75" />
            <stop offset="0.5" stopColor="#ffd08a" stopOpacity="0.3" />
            <stop offset="1" stopColor="#2a1005" stopOpacity="0.5" />
          </radialGradient>
          <linearGradient id="cups-skirt" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#5c2c12" />
            <stop offset="0.16" stopColor="#3d1b0c" />
            <stop offset="1" stopColor="#180a06" />
          </linearGradient>
        </defs>
        {/* front of the stall, with a scalloped valance under the edge */}
        <rect x={L} y={frontY} width={R - L} height={B - frontY} fill="url(#cups-skirt)" />
        {flags.map((x, i) => (
          <path
            key={i}
            d={`M${x} ${frontY + lip} h${flag} v${flag * 0.42} a${flag / 2} ${flag * 0.34} 0 0 1 ${-flag} 0 Z`}
            fill={i % 2 ? '#f3dfc0' : '#be123c'}
            opacity={0.92}
          />
        ))}
        {/* top */}
        <rect x={L} y={backY} width={R - L} height={frontY - backY} fill="url(#cups-wood)" />
        {planks.map((i) => {
          const x0 = vx + i * plank;
          const x1 = x0 + plank;
          const f = (x: number) => vx + (x - vx) * k;
          return (
            <path
              key={i}
              d={`M${x0} ${backY} H${x1} L${f(x1)} ${frontY} H${f(x0)} Z`}
              fill={i % 2 ? '#5f2f12' : '#f2b877'}
              fillOpacity={i % 2 ? 0.2 : 0.14}
              stroke="#4a220c"
              strokeOpacity="0.55"
              strokeWidth={Math.max(1, h * 0.004)}
            />
          );
        })}
        <rect x={L} y={backY} width={R - L} height={frontY - backY} fill="url(#cups-pool)" />
        {/* back edge and front edge catch the light */}
        <rect x={L} y={backY - h * 0.012} width={R - L} height={h * 0.022} fill="#f0b878" />
        <rect x={L} y={backY + h * 0.01} width={R - L} height={h * 0.008} fill="#4a220c" opacity="0.6" />
        <rect x={L} y={frontY} width={R - L} height={lip} fill="#e7a662" />
        <rect x={L} y={frontY + lip * 0.72} width={R - L} height={lip * 0.28} fill="#7a3f1a" />
      </svg>
    );
  },
);
