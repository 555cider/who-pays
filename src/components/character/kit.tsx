import React from 'react';
import { AccessoryId, Mood } from '../../data/roster';

/*
 * Shared kit for the snack cast. Every snack draws into the same 100×100 box (feet near y 88, facing slightly
 * right) with a thick outline, a face on the body, rubber-hose arms with white gloves and sneakers in the
 * member color. Faces, moods, props and the crown come from here so the cast reads as one family.
 */

/** Member-colored parts of a sprite: `solid` strong gear, `soft` light gear and emblems, `ink` dark trim. */
export interface Gear {
  solid: string;
  soft: string;
  ink: string;
}

export interface P {
  x: number;
  y: number;
}

/** Where the shared face, limbs and props go on a snack. */
export interface Anchors {
  eyes: [P, P];
  /** Eye and mouth size multiplier (1 ≈ 8 units tall eyes). */
  eyeScale?: number;
  mouth: P;
  blush: [P, P];
  /** Highest point of the body, where hats sit. */
  headTop: P;
  /** Half-width of the body at the hat line. */
  headR: number;
  /** Hat tilt in degrees (negative leans back). */
  tilt?: number;
  /** Where a bow tie sits (under the mouth). */
  neck: P;
  /** Side spot for a headphone cup. */
  ear: P;
  /** Top-back spot for a ribbon or flower. */
  side: P;
  sweat: P;
  /** Arm roots on the body edge: [back, front]. */
  shoulders: [P, P];
  /** Leg roots under the body: [back, front]. */
  hips: [P, P];
}

export type EyeStyle =
  | 'round'
  | 'wide'
  | 'half'
  | 'sleepy'
  | 'cool'
  | 'fierce'
  | 'stern'
  | 'wink'
  | 'sparkle'
  | 'dot'
  | 'sly'
  | 'lash'
  | 'smug'
  | 'neat'
  | 'cozy';
export type MouthKind =
  | 'smile'
  | 'smirk'
  | 'grin'
  | 'grit'
  | 'tongue'
  | 'tongueOut'
  | 'cat'
  | 'frown'
  | 'buck'
  | 'fang'
  | 'tiny'
  | 'warm'
  | 'none';
/** Idle arm pose, the snack's body language when standing still. */
export type Pose = 'down' | 'hips' | 'wave' | 'cheer' | 'shy' | 'flex' | 'think';

export interface Ctx {
  gear: Gear;
  running: boolean;
  mood: Mood;
  uid: string;
  /** A cap, beanie, party hat or headphones is on: hide hair or sprouts that would poke through. */
  hat: boolean;
}

export interface Snack {
  persona: { eyes: EyeStyle; mouth: MouthKind; blush?: boolean; iris?: string; pose: Pose };
  a: Anchors;
  /** Outline of the main body (one closed path); the payer's pale overlay is clipped to it. */
  silhouette: string;
  /** Drawn behind the arms and body: tails, back leaves, steam. */
  back?: (c: Ctx) => React.ReactNode;
  /** The snack itself, with its texture, under the face. */
  body: (c: Ctx) => React.ReactNode;
  /** Drawn after the face and before hats: toppings or hair that overlap the forehead. */
  front?: (c: Ctx) => React.ReactNode;
  /** Arm color; defaults to the outline color (rubber hose). */
  limb?: string;
}

export const OL = '#33283A';
const EYE = '#2B2233';
const MOUTH_IN = '#7A2D3B';
const TONGUE = '#FF7A93';
export const BLUSH = '#FF8FA8';
export const S = { stroke: OL, strokeWidth: 2, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
export const thin = (w: number) => ({ ...S, strokeWidth: w });

const anim = (running: boolean, cls: string) => (running ? cls : '');
const origin = (x: number, y: number): React.CSSProperties => ({ transformOrigin: `${x}px ${y}px` });

function starPoints(cx: number, cy: number, r: number, inner = 0.45, n = 5): string {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 === 0 ? r : r * inner;
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}
/* ---------- shared body parts ---------- */

/** Outlined stroke path (tails, coils). */
export const Rope: React.FC<{ d: string; w: number; color: string }> = ({ d, w, color }) => (
  <>
    <path d={d} fill="none" stroke={OL} strokeWidth={w + 4} strokeLinecap="round" strokeLinejoin="round" />
    <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
  </>
);

/** Sneaker in the member color, toe pointing right, centered near (x, y). */
const Shoe: React.FC<{ x: number; y: number; gear: Gear }> = ({ x, y, gear }) => (
  <>
    <path
      d={`M ${x - 5} ${y + 2.6} Q ${x - 5.6} ${y - 3.6} ${x + 0.4} ${y - 3.6} Q ${x + 6.6} ${y - 3} ${x + 7.6} ${y + 1} Q ${x + 8} ${y + 3.2} ${x + 5.4} ${y + 3.2} L ${x - 3.6} ${y + 3.2} Q ${x - 5} ${y + 3.2} ${x - 5} ${y + 2.6} Z`}
      fill={gear.solid}
      {...thin(1.8)}
    />
    <line
      x1={x - 3.8}
      y1={y + 1.5}
      x2={x + 6.4}
      y2={y + 1.5}
      stroke={gear.soft}
      strokeWidth="1.3"
      strokeLinecap="round"
    />
  </>
);
/* ---------- face kit ---------- */

/** One eye at p. side 0 = back eye (inner side is +x), 1 = front eye (inner side is -x). */
export const Eye: React.FC<{ p: P; side: 0 | 1; style: EyeStyle; mood: Mood; k: number; iris?: string }> = ({
  p,
  side,
  style,
  mood,
  k,
  iris,
}) => {
  const inner = side === 0 ? 1 : -1;
  const stroke = { stroke: EYE, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  const round = (rx = 3.3, ry = 4.3) => (
    <>
      <ellipse cx="0" cy="0" rx={rx} ry={ry} fill={EYE} />
      <circle cx={rx * 0.33} cy={-ry * 0.37} r={rx * 0.45} fill="#fff" />
      <circle cx={-rx * 0.3} cy={ry * 0.38} r={rx * 0.18} fill="#fff" />
    </>
  );
  let body: React.ReactNode;
  if (mood === 'happy') {
    body = <path d="M -4.2 1.6 Q 0 -4.6 4.2 1.6" strokeWidth="2.8" {...stroke} />;
  } else if (mood === 'sweat') {
    // Teary, trembling eyes under brows pushed up in the middle: the face of someone about to pay
    body = (
      <>
        <ellipse cx="0" cy="0" rx="3.8" ry="4.6" fill={EYE} />
        <path d="M -3.6 1.2 Q 0 3.4 3.6 1.2 Q 3 4.6 0 4.6 Q -3 4.6 -3.6 1.2 Z" fill="#7CC4FF" />
        <circle cx="1.3" cy="-1.6" r="1.7" fill="#fff" />
        <circle cx="-1.4" cy="-0.6" r="0.8" fill="#fff" />
        <g transform={`scale(${inner} 1)`}>
          <path d="M -5 -6.2 Q -1 -6.4 3.8 -9.6" strokeWidth="2.2" {...stroke} />
        </g>
      </>
    );
  } else if (mood === 'shock') {
    body = (
      <>
        <circle cx="0" cy="-0.4" r="5.8" fill="#fff" stroke={EYE} strokeWidth="1.7" />
        <circle cx="0.3" cy="-0.2" r="1.5" fill={EYE} />
      </>
    );
  } else if (mood === 'dizzy') {
    body = (
      <path
        d="M 0 0 a 0.7 0.7 0 0 1 1.4 0 a 1.4 1.4 0 0 1 -2.8 0 a 2.1 2.1 0 0 1 4.2 0 a 2.8 2.8 0 0 1 -5.6 0"
        strokeWidth="1.5"
        transform={side === 1 ? 'scale(-1 1)' : undefined}
        {...stroke}
      />
    );
  } else {
    switch (style) {
      case 'wide':
        body = (
          <>
            <circle cx="0" cy="0" r="5" fill="#fff" stroke={EYE} strokeWidth="1.6" />
            <circle cx="0.6" cy="0.4" r="3.2" fill={EYE} />
            <circle cx="1.7" cy="-0.9" r="1.2" fill="#fff" />
          </>
        );
        break;
      case 'half':
        body = (
          <>
            <path d="M -3.7 -0.6 A 3.7 4 0 0 0 3.7 -0.6 Z" fill={EYE} />
            <circle cx="1.2" cy="1.2" r="0.8" fill="#fff" />
            <path d="M -4.8 -0.6 L 4.6 -1.4" strokeWidth="2" {...stroke} />
          </>
        );
        break;
      case 'sleepy':
        body = (
          <>
            <path d="M -3.6 1 A 3.6 2.4 0 0 0 3.6 1 Z" fill={EYE} />
            <g transform={`scale(${inner} 1)`}>
              <path d="M -4.8 1.8 Q -1 -0.6 4.4 0.8" strokeWidth="2" {...stroke} />
            </g>
          </>
        );
        break;
      case 'cool':
        body = (
          <>
            <path
              d="M -3.8 -0.8 A 3.8 4 0 0 0 3.8 -0.8 Z"
              fill={iris ?? '#A3E048'}
              stroke={EYE}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <ellipse cx="0.5" cy="1.3" rx="0.9" ry="2.1" fill={EYE} />
            <path d="M -4.8 -0.9 L 4.8 -0.9" strokeWidth="2.2" {...stroke} />
          </>
        );
        break;
      case 'fierce':
        body = (
          <>
            {round()}
            <g transform={`scale(${inner} 1)`}>
              <path d="M -4.8 -8.6 L 4 -5.4" strokeWidth="2.8" {...stroke} />
            </g>
          </>
        );
        break;
      case 'stern':
        body = (
          <>
            {round(3, 3.6)}
            <g transform={`scale(${inner} 1)`}>
              <path d="M -5.2 -7.4 L 4.4 -5.6" strokeWidth="3.4" {...stroke} />
            </g>
          </>
        );
        break;
      case 'wink':
        body = side === 1 ? <path d="M -3.8 0 L 2.6 -2.6 M -3.8 0 L 2.6 2.6" strokeWidth="2.4" {...stroke} /> : round();
        break;
      case 'sparkle':
        body = (
          <>
            <ellipse cx="0" cy="0" rx="3.8" ry="4.8" fill={EYE} />
            <polygon points={starPoints(1, -1.4, 2.4, 0.35, 4)} fill="#fff" />
            <circle cx="-1.4" cy="2" r="0.8" fill="#FFC6E2" />
            <g transform={`scale(${inner} 1)`}>
              <path d="M -3 -3.6 L -5 -5.6 M -1 -4.6 L -1.8 -7" strokeWidth="1.4" {...stroke} />
            </g>
          </>
        );
        break;
      case 'dot':
        body = (
          <>
            <circle cx="0" cy="0" r="2.4" fill={EYE} />
            <circle cx="0.8" cy="-0.8" r="0.7" fill="#fff" />
          </>
        );
        break;
      case 'sly':
        body = (
          <g transform={`scale(${inner} 1)`}>
            <path
              d="M -4.6 -1.8 Q -0.6 -3.4 4.2 0.6 Q 0 2.8 -4.6 -1.8 Z"
              fill={EYE}
              stroke={EYE}
              strokeWidth="1"
              strokeLinejoin="round"
            />
            <path d="M -4.6 -1.8 L -6.6 -3.6" strokeWidth="1.6" {...stroke} />
            <circle cx="0.6" cy="-0.2" r="0.8" fill="#fff" />
          </g>
        );
        break;
      case 'lash':
        body = (
          <>
            {round()}
            <g transform={`scale(${inner} 1)`}>
              <path d="M -2.4 -3.8 L -4.4 -6 M -0.4 -4.4 L -1 -6.9" strokeWidth="1.4" {...stroke} />
            </g>
          </>
        );
        break;
      case 'smug':
        body = (
          <>
            <path d="M -3.6 -0.2 A 3.6 3.6 0 0 0 3.6 -0.2 Z" fill={EYE} />
            <path d="M -4.6 -0.3 L 4.4 -0.3" strokeWidth="2" {...stroke} />
            <path d="M -4.4 -6.4 Q 0 -9.6 4.4 -7" strokeWidth="2" {...stroke} />
          </>
        );
        break;
      case 'cozy':
        // Contentedly closed eyes curving down (‿), the opposite of the happy mood's ∩
        body = <path d="M -4 -1 Q 0 3.4 4 -1" strokeWidth="2.6" {...stroke} />;
        break;
      case 'neat':
        body = (
          <>
            {round(3, 3.9)}
            <path d="M -3.2 -6.6 L 3.2 -6.6" strokeWidth="1.8" {...stroke} />
          </>
        );
        break;
      default:
        body = round();
    }
  }
  return <g transform={`translate(${p.x} ${p.y}) scale(${k})`}>{body}</g>;
};

export const Mouth: React.FC<{ p: P; kind: MouthKind; mood: Mood; k?: number }> = ({ p, kind, mood, k = 1 }) => {
  if (kind === 'none' && mood === 'normal') return null;
  const line = {
    stroke: OL,
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  const openSmile = (
    <>
      <path d="M -4.4 -1.2 Q 0 -0.4 4.4 -1.2 Q 4 5.4 0 5.4 Q -4 5.4 -4.4 -1.2 Z" fill={MOUTH_IN} {...thin(1.5)} />
      <path d="M -2.4 4.4 Q 0.4 1.8 2.8 4.2 Q 0.4 5.6 -2.4 4.4 Z" fill={TONGUE} />
    </>
  );
  let body: React.ReactNode;
  if (mood === 'happy')
    body = (
      <>
        <path d="M -6 -1.6 Q 0 -0.6 6 -1.6 Q 5.4 7.4 0 7.4 Q -5.4 7.4 -6 -1.6 Z" fill={MOUTH_IN} {...thin(1.6)} />
        <path d="M -3.2 6.2 Q 0.4 2.6 3.6 5.9 Q 0.4 7.6 -3.2 6.2 Z" fill={TONGUE} />
      </>
    );
  else if (mood === 'sweat')
    // Wobbly, downturned mouth with clenched teeth showing
    body = (
      <>
        <path
          d="M -6 3 Q -4.5 -0.8 -3 1.4 Q -1.5 -1.6 0 0.8 Q 1.5 -1.6 3 1.4 Q 4.5 -0.8 6 3 Q 0 1.4 -6 3 Z"
          fill="#fff"
          {...thin(1.6)}
        />
      </>
    );
  else if (mood === 'shock') body = <ellipse cx="0" cy="2" rx="3.6" ry="5" fill={MOUTH_IN} {...thin(1.6)} />;
  else if (mood === 'dizzy')
    body = (
      <>
        <path d="M -4.4 0 Q -3.3 -1.6 -2.2 0 T 0 0 T 2.2 0 T 4.4 0" {...line} />
        <path d="M 1 0.6 Q 1.4 4.2 3.2 3.8 Q 4.4 3.2 3.4 0.2" fill={TONGUE} {...thin(1.2)} />
      </>
    );
  else {
    switch (kind) {
      case 'smile':
        body = <path d="M -3.2 -0.6 Q 0 3 3.2 -0.6" {...line} />;
        break;
      case 'smirk':
        body = <path d="M -3.6 0.4 Q 0.6 2.6 3.8 -1.8" {...line} />;
        break;
      case 'grin':
        body = (
          <>
            <path d="M -4.6 -1.2 L 4.6 -1.6 Q 4.4 4.6 0 4.8 Q -4.4 4.6 -4.6 -1.2 Z" fill="#fff" {...thin(1.6)} />
            <path d="M -4 1.4 Q 0 2.6 4.2 1.2" fill="none" stroke={OL} strokeWidth="0.9" />
          </>
        );
        break;
      case 'grit':
        body = (
          <>
            <rect x="-4.4" y="-1.8" width="8.8" height="4.2" rx="1.8" fill="#fff" {...thin(1.5)} />
            <path d="M -4 0.3 L 4 0.3 M -1.4 -1.6 L -1.4 2.2 M 1.4 -1.6 L 1.4 2.2" stroke={OL} strokeWidth="0.9" />
          </>
        );
        break;
      case 'tongue':
        body = openSmile;
        break;
      case 'tongueOut':
        body = (
          <>
            <path d="M -4.4 -1 Q 0 0 4.4 -1 Q 4 4.2 0 4.4 Q -4 4.2 -4.4 -1 Z" fill={MOUTH_IN} {...thin(1.5)} />
            <path d="M -1.8 1.6 Q -2.2 8 0.8 8 Q 3.8 8 3.4 1.6 Z" fill={TONGUE} {...thin(1.4)} />
            <path d="M 0.8 3 L 0.8 6" stroke="#E0526E" strokeWidth="0.9" strokeLinecap="round" />
          </>
        );
        break;
      case 'cat':
        body = <path d="M -3.8 -0.6 Q -1.9 2.6 0 0 Q 1.9 2.6 3.8 -0.6" {...line} />;
        break;
      case 'frown':
        body = <path d="M -3.4 1.8 Q 0 -1.2 3.4 1.8" {...line} strokeWidth="2.2" />;
        break;
      case 'buck':
        body = (
          <>
            <rect x="-2" y="0.2" width="4" height="3.8" rx="0.8" fill="#fff" {...thin(1.1)} />
            <path d="M 0 0.4 L 0 3.8" stroke={OL} strokeWidth="0.8" />
            <path d="M -3.6 -0.8 Q -1.8 1.6 0 0 Q 1.8 1.6 3.6 -0.8" {...line} />
          </>
        );
        break;
      case 'fang':
        body = (
          <>
            <path d="M -3.6 -0.8 Q 0 3.2 3.6 -0.8" {...line} />
            <path d="M 0.6 1 L 1.8 3.8 L 2.6 0.5 Z" fill="#fff" {...thin(0.9)} />
          </>
        );
        break;
      case 'tiny':
        body = <path d="M -1.8 0 Q 0 1.6 1.8 0" {...line} />;
        break;
      case 'warm':
        // A wide, softly open smile without a tongue
        body = <path d="M -4.4 -1 Q 0 0 4.4 -1 Q 3.8 3.8 0 3.8 Q -3.8 3.8 -4.4 -1 Z" fill={MOUTH_IN} {...thin(1.5)} />;
        break;
      default:
        body = null;
    }
  }
  return <g transform={`translate(${p.x} ${p.y}) scale(${k})`}>{body}</g>;
};

const SweatDrop: React.FC<{ x: number; y: number; k?: number }> = ({ x, y, k = 1 }) => (
  <path
    transform={`translate(${x} ${y}) scale(${k})`}
    d="M 0 -4.4 Q 3.2 -0.2 3.2 1.8 A 3.2 3.2 0 0 1 -3.2 1.8 Q -3.2 -0.2 0 -4.4 Z"
    fill="#8FD3FF"
    {...thin(1.3)}
  />
);

export const MoodFx: React.FC<{ a: Anchors; mood: Mood; top: number }> = ({ a, mood, top }) => {
  if (mood === 'sweat') {
    const k = a.eyeScale ?? 1;
    return (
      <>
        {/* Tears streaming down from both eyes */}
        {a.eyes.map((e, i) => (
          <path
            key={i}
            d={`M ${e.x - 1.6 * k} ${e.y + 4 * k} Q ${e.x - 3 * k} ${e.y + 9 * k} ${e.x - 1.4 * k} ${e.y + 13 * k} Q ${e.x} ${e.y + 15 * k} ${e.x + 0.4 * k} ${e.y + 12 * k} Q ${e.x + 0.6 * k} ${e.y + 8 * k} ${e.x + 0.2 * k} ${e.y + 4 * k} Z`}
            fill="#8FD3FF"
            stroke="#3B8BD9"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        ))}
        <SweatDrop x={a.sweat.x} y={a.sweat.y} k={1.3} />
        <SweatDrop x={a.sweat.x - 5} y={a.sweat.y + 10} k={0.8} />
      </>
    );
  }
  if (mood === 'dizzy') {
    const cx = a.headTop.x;
    const cy = top - 3;
    return (
      <>
        <ellipse
          cx={cx}
          cy={cy}
          rx={a.headR * 0.85}
          ry={4}
          fill="none"
          stroke="#FACC15"
          strokeWidth="1.2"
          strokeDasharray="2 2.5"
          opacity="0.8"
        />
        {[
          [cx - a.headR * 0.8, cy + 1.5, 3.6],
          [cx + 2, cy - 3.8, 3],
          [cx + a.headR * 0.75, cy + 1, 3.4],
        ].map(([x, y, r], i) => (
          <polygon
            key={i}
            points={starPoints(x, y, r)}
            fill="#FACC15"
            stroke={OL}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        ))}
      </>
    );
  }
  if (mood === 'shock') {
    const x = a.headTop.x + a.headR * 0.9;
    const y = top + 2;
    return (
      <path
        d={`M ${x + 2} ${y - 2} L ${x + 6} ${y - 7} M ${x + 5} ${y + 3} L ${x + 11} ${y + 1} M ${x - 3} ${y - 4} L ${x - 2} ${y - 10}`}
        stroke={OL}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    );
  }
  return null;
};

/* ---------- accessories ---------- */

export const HAT_LIKE: ReadonlySet<AccessoryId> = new Set(['cap', 'beanie', 'party', 'headphones']);
/** How far above headTop each accessory reaches, so the crown and dizzy stars clear it. */
export const HAT_HEIGHT: Partial<Record<AccessoryId, number>> = { cap: 9, beanie: 15, party: 26, headphones: 4 };

export const Accessory: React.FC<{ id: AccessoryId; a: Anchors; gear: Gear }> = ({ id, a, gear }) => {
  const s = a.headR / 22;
  const k = a.eyeScale ?? 1;
  const at = (p: P, rot = 0, sc = s) => `translate(${p.x} ${p.y}) rotate(${rot}) scale(${sc})`;
  const [e0, e1] = a.eyes;
  switch (id) {
    case 'cap':
      return (
        <g transform={at(a.headTop, a.tilt ?? -6)}>
          <path d="M -21 11 Q -21 -8 0 -8.5 Q 21 -8 21.5 11 Q 0 14 -21 11 Z" fill={gear.solid} {...S} />
          <path d="M 2 -8.5 Q 6 2 5 12.6" fill="none" stroke={gear.ink} strokeWidth="1" opacity="0.6" />
          <polygon
            points={starPoints(12, 2.5, 3.6)}
            fill={gear.soft}
            stroke={gear.ink}
            strokeWidth="0.8"
            strokeLinejoin="round"
          />
          <path d="M 14 10.6 Q 27 6.8 35 11.4 Q 30 15.2 15 14 Z" fill={gear.solid} {...S} />
          <circle cx="0.5" cy="-8.6" r="2.2" fill={gear.soft} {...thin(1.4)} />
        </g>
      );
    case 'beanie':
      return (
        <g transform={at(a.headTop, a.tilt ?? -6)}>
          <path d="M -21 9 Q -22 -11 0 -11.5 Q 22 -11 21 9 Z" fill={gear.solid} {...S} />
          <path
            d="M -7 -10 Q -8 0 -7.5 8 M 7 -10 Q 8 0 7.5 8"
            fill="none"
            stroke={gear.ink}
            strokeWidth="1"
            opacity="0.45"
          />
          <rect x="-23" y="5" width="46" height="8" rx="4" fill={gear.soft} {...S} />
          <path
            d="M -15 6.5 L -15 11.5 M -9 6.5 L -9 11.5 M -3 6.5 L -3 11.5 M 3 6.5 L 3 11.5 M 9 6.5 L 9 11.5 M 15 6.5 L 15 11.5"
            stroke={gear.ink}
            strokeWidth="1"
            opacity="0.5"
          />
          <circle cx="0" cy="-14" r="4.6" fill={gear.soft} {...S} />
        </g>
      );
    case 'party':
      return (
        <g transform={at(a.headTop, (a.tilt ?? -6) + 14)}>
          <path d="M -10 5 L 0 -23 L 10 5 Q 0 8.5 -10 5 Z" fill={gear.soft} {...S} />
          <path
            d="M -6.4 -5 L 6.4 -5 M -3.6 -13 L 3.6 -13"
            stroke={gear.solid}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <path
            d="M -9.6 4.4 L -6.4 1.6 L -3.2 4.8 L 0 2 L 3.2 4.8 L 6.4 1.6 L 9.6 4.4"
            fill="none"
            stroke={gear.solid}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="-24" r="3.6" fill={gear.solid} {...thin(1.6)} />
        </g>
      );
    case 'headphones': {
      const far = { x: a.headTop.x + a.headR * 0.85, y: a.headTop.y + 9 * s };
      return (
        <g>
          <path
            d={`M ${a.ear.x} ${a.ear.y - 5 * s} Q ${a.ear.x - 2 * s} ${a.headTop.y - 9 * s} ${a.headTop.x + 2 * s} ${a.headTop.y - 3.5 * s} Q ${far.x} ${a.headTop.y - 2 * s} ${far.x} ${far.y}`}
            fill="none"
            stroke={OL}
            strokeWidth={7 * s}
            strokeLinecap="round"
          />
          <path
            d={`M ${a.ear.x} ${a.ear.y - 5 * s} Q ${a.ear.x - 2 * s} ${a.headTop.y - 9 * s} ${a.headTop.x + 2 * s} ${a.headTop.y - 3.5 * s} Q ${far.x} ${a.headTop.y - 2 * s} ${far.x} ${far.y}`}
            fill="none"
            stroke="#4B5263"
            strokeWidth={3.4 * s}
            strokeLinecap="round"
          />
          <g transform={at(a.ear, -8)}>
            <rect x="-5.5" y="-7.5" width="11" height="15" rx="5" fill="#3A4152" {...S} />
            <circle cx="0.5" cy="0" r="3.4" fill={gear.solid} {...thin(1.3)} />
            <path
              d="M -3 -4.6 Q -2 -6 0 -6"
              fill="none"
              stroke="#fff"
              strokeWidth="1"
              strokeLinecap="round"
              opacity="0.7"
            />
          </g>
        </g>
      );
    }
    case 'ribbon':
      return (
        <g transform={at(a.side, -24)}>
          <path d="M 0 0 L -10 -6.5 Q -12.5 0 -10 6.5 Z" fill={gear.solid} {...S} />
          <path d="M 0 0 L 10 -6.5 Q 12.5 0 10 6.5 Z" fill={gear.solid} {...S} />
          <path d="M -7 -2.4 L -7 2.4 M 7 -2.4 L 7 2.4" stroke={gear.soft} strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="0" cy="0" r="3.2" fill={gear.solid} {...S} />
        </g>
      );
    case 'flower':
      return (
        <g transform={at(a.side, 10)}>
          {[0, 72, 144, 216, 288].map((deg) => (
            <circle
              key={deg}
              cx={4.4 * Math.cos(((deg - 90) * Math.PI) / 180)}
              cy={4.4 * Math.sin(((deg - 90) * Math.PI) / 180)}
              r="3.9"
              fill="#FF9EC4"
              {...thin(1.5)}
            />
          ))}
          <circle cx="0" cy="0" r="3" fill="#FFD43B" {...thin(1.4)} />
          <path d="M 3 7 Q 6 10 10 9" fill="none" stroke="#4CAF50" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'bowtie':
      return (
        <g transform={at({ x: a.neck.x, y: a.neck.y + 1.5 }, 0, s * 1.25)}>
          <path d="M 0 0 L -8.5 -5.6 Q -10 0 -8.5 5.6 Z" fill={gear.solid} {...S} />
          <path d="M 0 0 L 8.5 -5.6 Q 10 0 8.5 5.6 Z" fill={gear.solid} {...S} />
          <rect x="-2.6" y="-2.8" width="5.2" height="5.6" rx="1.6" fill={gear.soft} {...thin(1.6)} />
        </g>
      );
    case 'glasses': {
      const r = 5.8 * k;
      const temple = { x: e0.x - r - 7 * s, y: e0.y - 1 };
      return (
        <g fill="none" stroke={EYE} strokeLinecap="round">
          <line x1={e0.x - r} y1={e0.y - 0.5} x2={temple.x} y2={temple.y} strokeWidth="1.8" />
          <path
            d={`M ${e0.x + r * 0.85} ${e0.y - 1.4} Q ${(e0.x + e1.x) / 2} ${Math.min(e0.y, e1.y) - 3.6} ${e1.x - r * 0.85} ${e1.y - 1.4}`}
            strokeWidth="1.8"
          />
          <circle cx={e0.x} cy={e0.y} r={r} fill="#fff" fillOpacity="0.28" strokeWidth="2" />
          <circle cx={e1.x} cy={e1.y} r={r} fill="#fff" fillOpacity="0.28" strokeWidth="2" />
          <path
            d={`M ${e1.x + r * 0.2} ${e1.y - r * 0.65} Q ${e1.x + r * 0.6} ${e1.y - r * 0.5} ${e1.x + r * 0.7} ${e1.y - r * 0.15}`}
            stroke="#fff"
            strokeWidth="1.2"
          />
        </g>
      );
    }
    case 'sunglasses': {
      const w = 6.6 * k;
      const lens = (p: P) =>
        `M ${p.x - w} ${p.y - 3.6 * k} L ${p.x + w} ${p.y - 3.6 * k} Q ${p.x + w * 1.05} ${p.y + 4.8 * k} ${p.x} ${p.y + 5 * k} Q ${p.x - w * 1.05} ${p.y + 4.8 * k} ${p.x - w} ${p.y - 3.6 * k} Z`;
      return (
        <g>
          <line
            x1={e0.x - w}
            y1={e0.y - 3}
            x2={e0.x - w - 7 * s}
            y2={e0.y - 2}
            stroke={OL}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d={`M ${e0.x + w - 1} ${e0.y - 3.2 * k} L ${e1.x - w + 1} ${e1.y - 3.2 * k}`}
            stroke={OL}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path d={lens(e0)} fill="#1F2433" {...thin(1.8)} />
          <path d={lens(e1)} fill="#1F2433" {...thin(1.8)} />
          <path
            d={`M ${e0.x - w * 0.5} ${e0.y - 1.2 * k} L ${e0.x + w * 0.1} ${e0.y - 1.2 * k} M ${e1.x - w * 0.5} ${e1.y - 1.2 * k} L ${e1.x + w * 0.1} ${e1.y - 1.2 * k}`}
            stroke="#fff"
            strokeWidth="1.3"
            strokeLinecap="round"
            opacity="0.75"
          />
        </g>
      );
    }
    default:
      return null;
  }
};

/** Winner's crown, floated above whatever the head wears. */
export const Crown: React.FC<{ a: Anchors; accessory: AccessoryId }> = ({ a, accessory }) => {
  // On a party hat the crown balances on the cone's tip; otherwise it rides just above the head or hat
  const party = accessory === 'party';
  const s = a.headR / 22;
  const th = (((a.tilt ?? -6) + 14) * Math.PI) / 180;
  const x = party ? a.headTop.x + 27.5 * s * Math.sin(th) : a.headTop.x + 1;
  const y = party ? a.headTop.y - 27.5 * s * Math.cos(th) - 4 : a.headTop.y - (HAT_HEIGHT[accessory] ?? 0) - 6;
  return (
    <g transform={`translate(${x} ${y}) rotate(${party ? 8 : -6}) scale(${party ? 0.72 : 1})`}>
      <g className="animate-crown-float" style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
        <path d="M -11 4 L -12.5 -8.5 L -5.5 -2 L 0 -11.5 L 5.5 -2 L 12.5 -8.5 L 11 4 Z" fill="#FFC83D" {...S} />
        <rect x="-11.5" y="2" width="23" height="5" rx="1.6" fill="#F5A524" {...S} />
        <circle cx="0" cy="4.5" r="1.6" fill="#EF4444" />
        <circle cx="-6.5" cy="4.5" r="1.2" fill="#3B82F6" />
        <circle cx="6.5" cy="4.5" r="1.2" fill="#22C55E" />
        <circle cx="0" cy="-11.5" r="1.8" fill="#FFF3C4" {...thin(1.2)} />
      </g>
    </g>
  );
};

/* ---------- limbs ---------- */

/** Where a hand goes and how the elbow bends, both in box coordinates. */
interface ArmPlan {
  hand: P;
  bend: P;
  /** Open palm (shock) instead of a round glove. */
  open?: boolean;
}

/** Arm plans for [back, front]. The mood takes over the idle pose: cheering, gasping, wringing hands, flopping. */
function armPlans(pose: Pose, mood: Mood, running: boolean, a: Anchors): [ArmPlan, ArmPlan] {
  const [b, f] = a.shoulders;
  const m = a.mouth;
  const at = (s: P, dx: number, dy: number, bx: number, by: number, open = false): ArmPlan => ({
    hand: { x: s.x + dx, y: s.y + dy },
    bend: { x: s.x + bx, y: s.y + by },
    open,
  });
  // Running pumps the arms, except a cheering or panicking runner keeps the hands up (the pump turns it into waving or flailing)
  if (running && mood !== 'happy' && mood !== 'shock') return [at(b, -5, 11, -7, 4), at(f, 5, 11, 7, 4)];
  const p =
    mood === 'happy'
      ? 'cheer'
      : mood === 'shock'
        ? 'shock'
        : mood === 'sweat'
          ? 'beg'
          : mood === 'dizzy'
            ? 'limp'
            : pose;
  switch (p) {
    case 'hips':
      return [at(b, 1, 11, -9, 5), at(f, -1, 11, 9, 5)];
    case 'wave':
      return [at(b, -6, 12, -6, 5), at(f, 9, -15, 11, -3)];
    case 'cheer':
      return [at(b, -8, -15, -11, -4), at(f, 8, -15, 11, -4)];
    case 'shock':
      return [at(b, -10, -9, -11, 2, true), at(f, 10, -9, 11, 2, true)];
    case 'shy':
      return [at(b, -4, 12, -6, 6), { hand: { x: m.x - 2, y: m.y + 12 }, bend: { x: f.x + 4, y: f.y + 10 } }];
    case 'beg':
      // Both hands clasped under the chin, the back one peeking from behind
      return [at(b, 3, 3, -6, 6), { hand: { x: m.x + 2, y: m.y + 12.5 }, bend: { x: f.x + 5, y: f.y + 12 } }];
    case 'flex':
      return [at(b, -6, 12, -6, 5), at(f, 5, -12, 14, 1)];
    case 'think':
      return [at(b, -6, 12, -6, 5), { hand: { x: m.x + 7, y: m.y + 7 }, bend: { x: f.x + 8, y: f.y + 12 } }];
    case 'limp':
      return [at(b, -10, 12, -5, 7), at(f, 10, 12, 5, 7)];
    default:
      return [at(b, -6, 12, -6, 5), at(f, 6, 12, 6, 5)];
  }
}

const Arm: React.FC<{ s: P; plan: ArmPlan; color: string }> = ({ s, plan, color }) => (
  <>
    <path
      d={`M ${s.x} ${s.y} Q ${plan.bend.x} ${plan.bend.y} ${plan.hand.x} ${plan.hand.y}`}
      fill="none"
      stroke={OL}
      strokeWidth={color === OL ? 3.2 : 6}
      strokeLinecap="round"
    />
    {color !== OL && (
      <path
        d={`M ${s.x} ${s.y} Q ${plan.bend.x} ${plan.bend.y} ${plan.hand.x} ${plan.hand.y}`}
        fill="none"
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
      />
    )}
    {plan.open ? (
      <g transform={`translate(${plan.hand.x} ${plan.hand.y})`}>
        <path
          d="M -3.4 2.4 L -4.4 -2.6 M -1.4 1.6 L -1.6 -4.4 M 0.8 1.6 L 1.4 -4.2 M 2.8 2.2 L 4.2 -2"
          stroke={OL}
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <path
          d="M -3.4 2.4 L -4.4 -2.6 M -1.4 1.6 L -1.6 -4.4 M 0.8 1.6 L 1.4 -4.2 M 2.8 2.2 L 4.2 -2"
          stroke="#fff"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="0" cy="2.6" r="3.4" fill="#fff" {...thin(1.5)} />
      </g>
    ) : (
      <circle cx={plan.hand.x} cy={plan.hand.y} r="3.7" fill="#fff" {...thin(1.6)} />
    )}
  </>
);

/** Back limbs (drawn before the body) and front arm (after the face), so hands can reach the chin. */
export function limbs(c: Ctx, sn: Snack): { behind: React.ReactNode; front: React.ReactNode } {
  const { a } = sn;
  const color = sn.limb ?? OL;
  const [bp, fp] = armPlans(sn.persona.pose, c.mood, c.running, a);
  const [bs, fs] = a.shoulders;
  const leg = (h: P, cls: string) => (
    <g className={anim(c.running, cls)} style={origin(h.x, h.y)}>
      <path d={`M ${h.x} ${h.y} L ${h.x + 0.6} 84`} stroke={OL} strokeWidth="3.4" strokeLinecap="round" />
      <Shoe x={h.x + 1.6} y={86.4} gear={c.gear} />
    </g>
  );
  return {
    behind: (
      <>
        <g className={anim(c.running, 'animate-arm-back')} style={origin(bs.x, bs.y)}>
          <Arm s={bs} plan={bp} color={color} />
        </g>
        {leg(a.hips[0], 'animate-leg-back')}
        {leg(a.hips[1], 'animate-leg-front')}
      </>
    ),
    front: (
      <g className={anim(c.running, 'animate-arm-front')} style={origin(fs.x, fs.y)}>
        <Arm s={fs} plan={fp} color={color} />
      </g>
    ),
  };
}
