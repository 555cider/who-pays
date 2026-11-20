import { OL, S, Snack, thin } from '../kit';

const COB = '#FFD84A';
const COB_SHADE = '#F2BC2A';
const HUSK = '#7CC659';
const HUSK_DARK = '#4E9A3C';
const BODY = 'M 50 16 Q 72 17 73 44 L 72 70 Q 70 78 50 78 Q 30 78 28 70 L 27 44 Q 28 17 50 16 Z';

/** 옥수수: a sporty corn cob, husks flung back like a cape, buck-toothed grin and full of beans. */
export const corn: Snack = {
  persona: { eyes: 'wide', mouth: 'buck', pose: 'cheer' },
  silhouette: BODY,
  a: {
    eyes: [
      { x: 43, y: 49 },
      { x: 59.5, y: 49 },
    ],
    eyeScale: 1.08,
    mouth: { x: 51.5, y: 57.5 },
    blush: [
      { x: 36, y: 56 },
      { x: 67, y: 56 },
    ],
    headTop: { x: 50, y: 20 },
    headR: 19,
    tilt: 0,
    neck: { x: 51, y: 68 },
    ear: { x: 73, y: 45 },
    side: { x: 33, y: 24 },
    sweat: { x: 29, y: 38 },
    shoulders: [
      { x: 28, y: 56 },
      { x: 72, y: 56 },
    ],
    hips: [
      { x: 41, y: 77 },
      { x: 58, y: 77 },
    ],
  },
  back: () => (
    <>
      {/* Husk leaves peeling down both sides */}
      <path d="M 40 77 Q 22 72 16 56 Q 12 44 15 33 Q 24 44 30 56 Q 34 66 40 77 Z" fill={HUSK} {...S} />
      <path d="M 60 77 Q 78 72 84 56 Q 88 44 85 33 Q 76 44 70 56 Q 66 66 60 77 Z" fill={HUSK} {...S} />
      <path
        d="M 18 40 Q 24 56 36 72 M 82 40 Q 76 56 64 72"
        fill="none"
        stroke={HUSK_DARK}
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </>
  ),
  body: () => (
    <>
      <path d={BODY} fill={COB} {...S} />
      {/* Right side shade */}
      <path
        d="M 72 36 Q 73.5 44 73 52 L 72 70 Q 70.5 77 60 77.8 Q 67 72 68 62 L 69 44 Q 69.5 39 72 36 Z"
        fill={COB_SHADE}
      />
      {/* Kernel grid: strong on the edges, faint across the face */}
      <g fill="none" stroke={OL} strokeWidth="1.1" strokeLinecap="round" opacity="0.35">
        <path d="M 35 21 Q 50 24 65 21" />
        <path d="M 30 29 Q 50 33 70 29" />
        <path d="M 28 37 Q 34 39 37 39.5 M 63 39.5 Q 67 39 72 37" />
        <path d="M 27.5 66 Q 34 68 38 68.5 M 64 68.5 Q 68 68 72 66" />
        <path d="M 30 74 Q 50 77 70 74" />
        <path d="M 42 17.5 L 41 29.5 M 50 16.5 L 50 31 M 58 17.5 L 59 29.5" />
        <path d="M 34 30 L 33 66 M 67 30 L 67.5 66" />
      </g>
      {/* Husk tips wrapping over the bottom corners */}
      <path d="M 28 62 Q 36 70 44 78 Q 32 78 28 72 Z" fill={HUSK} {...thin(1.8)} />
      <path d="M 72 62 Q 64 70 56 78 Q 68 78 72 72 Z" fill={HUSK} {...thin(1.8)} />
      {/* Shine */}
      <path d="M 31 46 Q 31 33 36 25" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
    </>
  ),
};
