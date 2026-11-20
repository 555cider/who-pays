import { OL, S, Snack, thin } from '../kit';

const CRUST = '#C9843F';
const CRUST_SHADE = '#A86A2E';
const CRUMB = '#FFEBC4';
const CRUMB_SHADE = '#F5D9A6';
const BODY =
  'M 26 77 L 25 46 Q 15 42 18 32 Q 22 20 38 23 Q 50 16 62 23 Q 78 20 82 32 Q 85 42 75 46 L 74 77 Q 50 79 26 77 Z';

/** 식빵: a laid-back slice of bread, puffy top, golden crust, never in a hurry. */
export const toast: Snack = {
  persona: { eyes: 'half', mouth: 'smile', pose: 'think' },
  silhouette: BODY,
  a: {
    eyes: [
      { x: 43, y: 50 },
      { x: 60, y: 50 },
    ],
    eyeScale: 1.1,
    mouth: { x: 51.5, y: 58.5 },
    blush: [
      { x: 36, y: 57 },
      { x: 67, y: 57 },
    ],
    headTop: { x: 50, y: 22 },
    headR: 24,
    tilt: 0,
    neck: { x: 51, y: 69 },
    ear: { x: 77, y: 47 },
    side: { x: 26, y: 26 },
    sweat: { x: 24, y: 38 },
    shoulders: [
      { x: 26, y: 56 },
      { x: 74, y: 56 },
    ],
    hips: [
      { x: 41, y: 77 },
      { x: 58, y: 77 },
    ],
  },
  body: () => (
    <>
      <path d={BODY} fill={CRUST} {...S} />
      {/* Darker crust edge on the right */}
      <path d="M 80 28 Q 85 40 75 46 L 74 77 Q 72 77.5 70 77.6 L 70.5 44 Q 79 40 80 28 Z" fill={CRUST_SHADE} />
      {/* Soft crumb */}
      <path
        d="M 30.5 73.5 L 30 43 Q 21 40 23 33 Q 26 25 39 28 Q 50 22 61 28 Q 74 25 77 33 Q 79 40 70 43 L 69.5 73.5 Q 50 75 30.5 73.5 Z"
        fill={CRUMB}
        {...thin(1.6)}
      />
      <path d="M 31 66 Q 50 70 69 66 L 69.5 73.5 Q 50 75 30.5 73.5 Z" fill={CRUMB_SHADE} />
      {/* Crumb pores */}
      <g fill="none" stroke={OL} strokeWidth="1.2" strokeLinecap="round" opacity="0.4">
        <path d="M 34 36 q 1.5 -1 3 0" />
        <path d="M 58 32 q 1.5 -1 3 0" />
        <path d="M 66 37 q 1.2 -0.8 2.4 0" />
        <path d="M 35 68 q 1.5 -1 3 0" />
        <path d="M 62 69 q 1.5 -1 3 0" />
        <path d="M 47 30 q 1.2 -0.8 2.4 0" />
      </g>
      {/* Shine */}
      <path d="M 26 32 Q 29 27 35 26.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M 34 48 L 34 58" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" opacity="0.9" />
    </>
  ),
};
