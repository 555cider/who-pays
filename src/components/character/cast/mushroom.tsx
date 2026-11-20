import { OL, S, Snack, thin } from '../kit';

const CAP = '#8A5A3B';
const CAP_DARK = '#6E4429';
const CRACK = '#EBD6B3';
const GILL = '#E9D9B8';
const STEM = '#FBF1DC';
const STEM_SHADE = '#EADBBB';

const SIL =
  'M 27 70 Q 28 60 30 47.5 Q 20 47 13 44 Q 12 22 50 16 Q 88 22 87 44 Q 80 47 70 47.5 Q 72 60 73 70 Q 73 77 50 77 Q 27 77 27 70 Z';

/** 표고버섯: a wise old shiitake under a wide cracked brown cap, always mulling something over. */
export const mushroom: Snack = {
  persona: { eyes: 'stern', mouth: 'tiny', pose: 'think' },
  silhouette: SIL,
  a: {
    eyes: [
      { x: 43, y: 56 },
      { x: 59.5, y: 56 },
    ],
    eyeScale: 1.08,
    mouth: { x: 51.5, y: 63.5 },
    blush: [
      { x: 35.5, y: 62.5 },
      { x: 66.5, y: 62.5 },
    ],
    headTop: { x: 50, y: 17 },
    headR: 23,
    tilt: -4,
    neck: { x: 51, y: 71 },
    ear: { x: 84, y: 38 },
    side: { x: 25, y: 25 },
    sweat: { x: 27, y: 52 },
    shoulders: [
      { x: 29, y: 60 },
      { x: 71.5, y: 60 },
    ],
    hips: [
      { x: 41, y: 76 },
      { x: 58, y: 76 },
    ],
  },
  body: () => (
    <>
      {/* Stem */}
      <path d="M 27 70 Q 28 60 30 44 L 70 44 Q 72 60 73 70 Q 73 77 50 77 Q 27 77 27 70 Z" fill={STEM} {...S} />
      <path d="M 27.5 68 Q 34 74.5 50 75 Q 66 74.5 72.5 68 Q 73 75.5 50 76 Q 27 75.5 27.5 68 Z" fill={STEM_SHADE} />
      <g fill="none" stroke={OL} strokeWidth="1.2" strokeLinecap="round" opacity="0.35">
        <path d="M 33 67 L 33.5 72" />
        <path d="M 67.5 67 L 67 72" />
      </g>
      {/* Gills peeking under the cap */}
      <path d="M 16 44 Q 32 50.5 50 50.5 Q 68 50.5 84 44 Q 68 47 50 47 Q 32 47 16 44 Z" fill={GILL} {...thin(1.6)} />
      <g stroke={OL} strokeWidth="1" strokeLinecap="round" opacity="0.4">
        <path d="M 26 46.6 L 27 48.4 M 36 47.6 L 36.6 49.6 M 64 47.6 L 63.4 49.6 M 74 46.6 L 73 48.4" />
      </g>
      {/* Cap */}
      <path d="M 13 44 Q 12 22 50 16 Q 88 22 87 44 Q 70 48 50 47.5 Q 30 48 13 44 Z" fill={CAP} {...S} />
      <path
        d="M 14.5 38 Q 30 44 50 44 Q 70 44 85.5 38 Q 87 42 86 44 Q 70 48 50 47.5 Q 30 48 14 44 Q 13.5 41 14.5 38 Z"
        fill={CAP_DARK}
      />
      {/* Cracked light pattern on top */}
      <g fill="none" stroke={CRACK} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 38 21 L 41 25 L 37.5 29 M 41 25 L 46.5 26.5" />
        <path d="M 58 20 L 56 25 L 61 28 M 56 25 L 52.5 29.5" />
        <path d="M 27 29 L 31.5 31.5 L 29.5 36" />
        <path d="M 70 26 L 69 31.5 L 74.5 34" />
        <path d="M 43 35.5 L 48.5 34 L 52 38.5 M 48.5 34 L 50 30.5" />
        <path d="M 62 37 L 65 39.5" />
        <path d="M 20 36 L 23.5 38.5" />
      </g>
      {/* Shine */}
      <path
        d="M 20 33 Q 23 25 32 21"
        fill="none"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        opacity="0.85"
      />
      <path d="M 32.5 53 Q 32 57 32 61" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
};
