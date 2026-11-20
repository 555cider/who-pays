import { OL, S, Snack, thin } from '../kit';

const CUSTARD = '#FFE28A';
const SHADE = '#F5C95A';
const CARAMEL = '#8A4B22';
const CARAMEL_HI = '#B4692F';
const BODY = 'M 27 41 Q 27 30 50 29 Q 73 30 73 41 L 80 69 Q 82 77 71 77 L 29 77 Q 18 77 20 69 Z';

/** 푸딩: a wobbly custard pudding with a glossy caramel cap, all sparkles and giggles. */
export const pudding: Snack = {
  persona: { eyes: 'sparkle', mouth: 'tongue', blush: true, pose: 'shy' },
  silhouette: BODY,
  a: {
    eyes: [
      { x: 43, y: 53 },
      { x: 60, y: 53 },
    ],
    eyeScale: 1.15,
    mouth: { x: 51.5, y: 61.5 },
    blush: [
      { x: 35, y: 60 },
      { x: 68, y: 60 },
    ],
    headTop: { x: 50, y: 31 },
    headR: 21,
    tilt: 0,
    neck: { x: 51, y: 71 },
    ear: { x: 75, y: 45 },
    side: { x: 32, y: 32 },
    sweat: { x: 26, y: 47 },
    shoulders: [
      { x: 24, y: 60 },
      { x: 77, y: 60 },
    ],
    hips: [
      { x: 41, y: 76 },
      { x: 58, y: 76 },
    ],
  },
  body: () => (
    <>
      <path d={BODY} fill={CUSTARD} {...S} />
      {/* Base shade */}
      <path
        d="M 21 69 Q 22 74.5 30 74.5 L 70 74.5 Q 78 74.5 79 69 Q 81 76 71 76 L 29 76 Q 19 76 21 69 Z"
        fill={SHADE}
      />
      <path d="M 74 45 L 79.5 68" fill="none" stroke={SHADE} strokeWidth="3" strokeLinecap="round" />
      {/* Caramel cap dripping down */}
      <path
        d="M 27 41 Q 27 30 50 29 Q 73 30 73 41 L 73.6 43.5 Q 72 49 69.5 44.5 Q 67 41.5 63 42.5 Q 58 43.5 54 42 Q 51 41.5 50 44 Q 48.5 47 46.5 43.5 Q 44 41 38 42 Q 34 43 33 46 Q 31.5 49.5 30 45.5 Q 28.5 42.5 26.6 43 Z"
        fill={CARAMEL}
        {...S}
      />
      <path d="M 35 34 Q 43 31 51 31" fill="none" stroke={CARAMEL_HI} strokeWidth="3" strokeLinecap="round" />
      <circle cx="56" cy="31.5" r="1.3" fill="#fff" opacity="0.9" {...thin(0)} />
      {/* Jiggle marks pressed into the custard */}
      <g fill="none" stroke={OL} strokeWidth="1.3" strokeLinecap="round" opacity="0.4">
        <path d="M 28 68 Q 31 66.5 34 68" />
        <path d="M 68 68 Q 71 66.5 74 68" />
      </g>
      {/* Shine */}
      <path d="M 27.5 52 L 25 64" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="68" r="1.3" fill="#fff" {...thin(0)} />
    </>
  ),
};
