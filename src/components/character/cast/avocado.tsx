import { OL, S, Snack, thin } from '../kit';

const SKIN = '#3E6B2E';
const RING = '#B5D26A';
const FLESH = '#E5F0A6';
const PIT = '#9A5B34';
const PIT_DARK = '#7A4426';

const SIL =
  'M 50 15 Q 65 15 69 32 Q 72 43 79 54 Q 85 68 74 74.5 Q 64 78 50 78 Q 36 78 26 74.5 Q 15 68 21 54 Q 28 43 31 32 Q 35 15 50 15 Z';
const FLESH_D =
  'M 50 19 Q 62 19 65.5 33 Q 68.5 44 75 55.5 Q 80 66.5 71.5 71.5 Q 62 74.5 50 74.5 Q 38 74.5 28.5 71.5 Q 20 66.5 25 55.5 Q 31.5 44 34.5 33 Q 38 19 50 19 Z';

/** 아보카도: a chill, confident half avocado showing off a big round pit belly. */
export const avocado: Snack = {
  persona: { eyes: 'smug', mouth: 'smile', pose: 'wave' },
  silhouette: SIL,
  a: {
    eyes: [
      { x: 43.5, y: 44.5 },
      { x: 58.5, y: 44.5 },
    ],
    eyeScale: 1.05,
    mouth: { x: 51, y: 51.5 },
    blush: [
      { x: 36, y: 50.5 },
      { x: 65.5, y: 50.5 },
    ],
    headTop: { x: 50, y: 16 },
    headR: 16,
    tilt: -4,
    neck: { x: 51, y: 56.5 },
    ear: { x: 69, y: 34 },
    side: { x: 36, y: 22 },
    sweat: { x: 31, y: 38 },
    shoulders: [
      { x: 22, y: 60 },
      { x: 78, y: 60 },
    ],
    hips: [
      { x: 41, y: 77 },
      { x: 58, y: 77 },
    ],
  },
  body: () => (
    <>
      {/* Dark skin */}
      <path d={SIL} fill={SKIN} {...S} />
      {/* Light-green ring and pale flesh */}
      <path d={FLESH_D} fill={RING} {...thin(1.4)} />
      <path
        d="M 50 22 Q 60 22 63 34 Q 66 45 72 56 Q 76.5 65.5 69.5 69.5 Q 61 72 50 72 Q 39 72 30.5 69.5 Q 23.5 65.5 28 56 Q 34 45 37 34 Q 40 22 50 22 Z"
        fill={FLESH}
      />
      {/* Pit belly */}
      <circle cx="51" cy="66" r="8" fill={PIT} {...S} />
      <path d="M 45 69 Q 47.5 73 52 73.2 Q 57 72.8 58.8 68.5 Q 57.5 71.6 52 71.8 Q 47 71.6 45 69 Z" fill={PIT_DARK} />
      <path
        d="M 46 64.5 Q 47 60.5 50.5 59.8"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.9"
      />
      {/* Flesh texture */}
      <g fill="none" stroke={OL} strokeWidth="1.1" strokeLinecap="round" opacity="0.3">
        <path d="M 30 62 Q 29 66 31 68" />
        <path d="M 71 62 Q 72 66 70 68" />
      </g>
      {/* Skin shine */}
      <path
        d="M 37 24 Q 40 18.5 46 17.6"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path d="M 33 40 Q 33.5 35 35 32" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
};
