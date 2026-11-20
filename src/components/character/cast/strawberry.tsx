import { OL, S, Snack, thin } from '../kit';

const BERRY = '#F2475A';
const SHADE = '#CC3044';
const SEED = '#FFE08A';
const LEAF = '#4CB863';
const LEAF_DARK = '#2F8A47';
const BODY = 'M 50 78 Q 30 76 22 56 Q 17 40 28 31 Q 39 25 50 29 Q 61 25 72 31 Q 83 40 78 56 Q 70 76 50 78 Z';

const seeds: [number, number][] = [
  [25, 46],
  [27, 57],
  [33, 66],
  [42, 72.5],
  [60, 72.5],
  [69, 66],
  [75, 57],
  [76, 46],
  [51, 74.5],
];

/** 딸기: a sweet, slightly vain strawberry who knows her leafy hat looks great. */
export const strawberry: Snack = {
  persona: { eyes: 'lash', mouth: 'smirk', blush: true, pose: 'hips' },
  silhouette: BODY,
  a: {
    eyes: [
      { x: 43, y: 50 },
      { x: 60, y: 50 },
    ],
    eyeScale: 1.1,
    mouth: { x: 51.5, y: 58.5 },
    blush: [
      { x: 35, y: 57 },
      { x: 68, y: 57 },
    ],
    headTop: { x: 50, y: 25 },
    headR: 22,
    tilt: 0,
    neck: { x: 51, y: 68 },
    ear: { x: 79, y: 47 },
    side: { x: 30, y: 30 },
    sweat: { x: 23, y: 42 },
    shoulders: [
      { x: 22, y: 53 },
      { x: 78, y: 53 },
    ],
    hips: [
      { x: 42, y: 76 },
      { x: 58, y: 76 },
    ],
  },
  body: () => (
    <>
      <path d={BODY} fill={BERRY} {...S} />
      {/* Lower-right shade */}
      <path d="M 79 50 Q 78 66 66 73 Q 58 77.5 50 78 Q 66 70 73 58 Q 77 52 79 50 Z" fill={SHADE} />
      {/* Seeds around the edge, none on the face */}
      {seeds.map(([x, y]) => (
        <ellipse
          key={`${x}-${y}`}
          cx={x}
          cy={y}
          rx="1"
          ry="1.5"
          fill={SEED}
          stroke={OL}
          strokeWidth="0.6"
          strokeOpacity="0.6"
        />
      ))}
      {/* Leafy calyx like a little hat */}
      <path
        d="M 50 31 L 40 39 L 42 32 L 30 35 L 36 28.5 L 27 26 L 39 24.5 L 42 19 L 50 24 L 58 19 L 61 24.5 L 73 26 L 64 28.5 L 70 35 L 58 32 L 60 39 Z"
        fill={LEAF}
        {...thin(1.8)}
      />
      <path
        d="M 50 24 L 50 30 M 44 27 L 40 31 M 56 27 L 60 31"
        fill="none"
        stroke={LEAF_DARK}
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      {/* Stem */}
      <path d="M 50 24 Q 49 18 52 14" fill="none" stroke={OL} strokeWidth="4.4" strokeLinecap="round" />
      <path d="M 50 24 Q 49 18 52 14" fill="none" stroke={LEAF_DARK} strokeWidth="2" strokeLinecap="round" />
      {/* Shine */}
      <path d="M 25 50 Q 24 42 29 37" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="25.5" cy="55" r="1.3" fill="#fff" {...thin(0)} />
    </>
  ),
};
