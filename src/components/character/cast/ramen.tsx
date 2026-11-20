import { OL, Rope, S, Snack, thin } from '../kit';

const CUP = '#FFFFFF';
const BAND = '#E5484D';
const NOODLE = '#F6D36A';

/** 컵라면: a hot-blooded cup noodle, messy noodle hair, chopsticks stuck in like an antenna. */
export const ramen: Snack = {
  persona: { eyes: 'fierce', mouth: 'grin', pose: 'flex' },
  silhouette: 'M 22 37 L 78 37 L 71 76 Q 50 79 29 76 Z',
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
    headTop: { x: 50, y: 22 },
    headR: 21,
    tilt: -4,
    neck: { x: 51, y: 69 },
    ear: { x: 76, y: 47 },
    side: { x: 31, y: 26 },
    sweat: { x: 25, y: 46 },
    shoulders: [
      { x: 26, y: 53 },
      { x: 75, y: 53 },
    ],
    hips: [
      { x: 41, y: 77 },
      { x: 58, y: 77 },
    ],
  },
  back: () => (
    <>
      {/* Peeled-back foil lid */}
      <path d="M 27 36 L 13 13 Q 24 5 36 15 L 41 36 Z" fill="#DCE2EA" {...S} />
      <path d="M 18 16 Q 25 11 32 17" fill="none" stroke={BAND} strokeWidth="2.4" strokeLinecap="round" />
      {/* Chopsticks */}
      <Rope d="M 59 34 L 79 2" w={2.6} color="#D8A86B" />
      <Rope d="M 64 34 L 87 7" w={2.6} color="#D8A86B" />
      {/* Steam */}
      <g fill="none" stroke="#C9D6E3" strokeWidth="2" strokeLinecap="round" opacity="0.9">
        <path d="M 44 16 Q 48 11 44 7 Q 40 3 44 -2" />
      </g>
    </>
  ),
  body: () => (
    <>
      <path d="M 22 37 L 78 37 L 71 76 Q 50 79 29 76 Z" fill={CUP} {...S} />
      {/* Red band with a zigzag edge */}
      <path d="M 25.6 63 L 74.4 63 L 72.6 72 Q 50 74.6 27.4 72 Z" fill={BAND} />
      <path
        d="M 25.6 63 L 29 61 L 33 63 L 37 61 L 41 63 L 45 61 L 49 63 L 53 61 L 57 63 L 61 61 L 65 63 L 69 61 L 74.4 63"
        fill="none"
        stroke={BAND}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M 22 37 L 78 37 L 71 76 Q 50 79 29 76 Z" fill="none" {...S} />
      {/* Cup shine */}
      <path d="M 27 44 L 29.5 58" stroke="#E6ECF3" strokeWidth="3" strokeLinecap="round" />
      {/* Noodle mop spilling over the rim */}
      <path d="M 24 37 Q 22 25 34 24 Q 38 16 48 19 Q 56 13 64 20 Q 76 20 76 33 L 76 37 Z" fill={NOODLE} {...S} />
      <g fill="none" stroke="#D9A93A" strokeWidth="1.4" strokeLinecap="round">
        <path d="M 28 33 Q 31 27 35 31 Q 39 35 42 29 Q 45 24 49 30 Q 52 34 56 28 Q 59 23 63 29 Q 66 33 70 27" />
        <path d="M 34 24 Q 38 21 41 25 M 52 19 Q 56 17 58 21 M 65 22 Q 70 22 71 27" />
      </g>
      {/* Stray noodles hanging over the rim */}
      <path d="M 30 36 Q 29 42 32 45 Q 34 47 33 50" fill="none" stroke={OL} strokeWidth="4.2" strokeLinecap="round" />
      <path d="M 30 36 Q 29 42 32 45 Q 34 47 33 50" fill="none" stroke={NOODLE} strokeWidth="2" strokeLinecap="round" />
      <path d="M 70 36 Q 72 40 69 43" fill="none" stroke={OL} strokeWidth="4.2" strokeLinecap="round" />
      <path d="M 70 36 Q 72 40 69 43" fill="none" stroke={NOODLE} strokeWidth="2" strokeLinecap="round" />
      {/* Rim */}
      <rect x="20.5" y="35" width="59" height="5" rx="2.5" fill={CUP} {...thin(1.8)} />
    </>
  ),
};
