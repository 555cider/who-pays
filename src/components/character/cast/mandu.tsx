import { OL, S, Snack, thin } from '../kit';

const SKIN = '#FFF7EA';
const SHADE = '#F0DFC4';

/** 만두: a plump steamed dumpling, shy and soft, pleats on top like a little crest. */
export const mandu: Snack = {
  persona: { eyes: 'round', mouth: 'cat', blush: true, pose: 'shy' },
  silhouette: 'M 19 66 Q 17 42 33 31 Q 50 21 67 31 Q 83 42 81 66 Q 81 77 50 77 Q 19 77 19 66 Z',
  a: {
    eyes: [
      { x: 43, y: 52 },
      { x: 60, y: 52 },
    ],
    eyeScale: 1.15,
    mouth: { x: 51.5, y: 60.5 },
    blush: [
      { x: 35, y: 59 },
      { x: 68, y: 59 },
    ],
    headTop: { x: 50, y: 24 },
    headR: 19,
    tilt: 0,
    neck: { x: 51, y: 71 },
    ear: { x: 79, y: 50 },
    side: { x: 33, y: 31 },
    sweat: { x: 24, y: 44 },
    shoulders: [
      { x: 22, y: 60 },
      { x: 79, y: 60 },
    ],
    hips: [
      { x: 41, y: 76 },
      { x: 58, y: 76 },
    ],
  },
  back: () => (
    // Steam curling off the top
    <g fill="none" stroke="#C9D6E3" strokeWidth="2" strokeLinecap="round" opacity="0.9">
      <path d="M 70 20 Q 74 15 70 11 Q 66 7 70 2" />
      <path d="M 78 26 Q 81 22 78 19" />
    </g>
  ),
  body: () => (
    <>
      <path d="M 19 66 Q 17 42 33 31 Q 50 21 67 31 Q 83 42 81 66 Q 81 77 50 77 Q 19 77 19 66 Z" fill={SKIN} {...S} />
      {/* Belly shade */}
      <path d="M 22 66 Q 30 74 50 74.5 Q 70 74 78 66 Q 79 74 50 75.5 Q 21 74 22 66 Z" fill={SHADE} />
      {/* Pinched crest of pleats */}
      <path
        d="M 29 34 Q 31 25 36 28 Q 38 19 44 24 Q 47 15 53 22 Q 57 16 61 24 Q 66 20 68 28 Q 72 27 71 34 Q 50 27 29 34 Z"
        fill={SKIN}
        {...S}
      />
      <g fill="none" stroke={OL} strokeWidth="1.4" strokeLinecap="round" opacity="0.55">
        <path d="M 36 29 Q 37 34 35 38" />
        <path d="M 44 25 Q 45 31 44 36" />
        <path d="M 53 23 Q 54 29 54 35" />
        <path d="M 61 25 Q 61 31 63 36" />
      </g>
      {/* Soft shine */}
      <path d="M 27 48 Q 28 40 34 36" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="25.5" cy="53" r="1.4" fill="#fff" {...thin(0)} />
    </>
  ),
};
