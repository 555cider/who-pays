import { OL, S, Snack, thin } from '../kit';

const FLORET = '#5DB55A';
const FLORET_DARK = '#3F9046';
const FLORET_LIT = '#86CF6E';
const STALK = '#E1F0BC';
const STALK_SHADE = '#C6DE93';

const SIL =
  'M 24 70 Q 27 58 30 46 Q 14 42 17 33 Q 14 22 26 21 Q 30 12 41 15 Q 50 8 59 15 Q 70 12 74 21 Q 86 22 83 33 Q 86 42 70 46 Q 73 58 76 70 Q 78 77 50 77 Q 22 77 24 70 Z';

/** 브로콜리: a laid-back broccoli with a big fluffy floret afro, face on the pale stalk. */
export const broccoli: Snack = {
  persona: { eyes: 'cool', mouth: 'smirk', pose: 'hips' },
  silhouette: SIL,
  a: {
    eyes: [
      { x: 43, y: 55 },
      { x: 59.5, y: 55 },
    ],
    eyeScale: 1.05,
    mouth: { x: 51.5, y: 63 },
    blush: [
      { x: 35, y: 62 },
      { x: 67, y: 62 },
    ],
    headTop: { x: 50, y: 13 },
    headR: 22,
    tilt: -4,
    neck: { x: 51, y: 71 },
    ear: { x: 81, y: 36 },
    side: { x: 27, y: 21 },
    sweat: { x: 26, y: 50 },
    shoulders: [
      { x: 27.5, y: 60 },
      { x: 72.5, y: 60 },
    ],
    hips: [
      { x: 41, y: 76 },
      { x: 58, y: 76 },
    ],
  },
  body: () => (
    <>
      {/* Stalk */}
      <path d="M 24 70 Q 27 58 30 42 L 70 42 Q 73 58 76 70 Q 78 77 50 77 Q 22 77 24 70 Z" fill={STALK} {...S} />
      <path d="M 25 69 Q 32 74.5 50 75 Q 68 74.5 75 69 Q 77 75.5 50 76 Q 23 75.5 25 69 Z" fill={STALK_SHADE} />
      <g fill="none" stroke={OL} strokeWidth="1.3" strokeLinecap="round" opacity="0.4">
        <path d="M 33 66 Q 32 70 33.5 73" />
        <path d="M 68 66 Q 69 70 67.5 73" />
      </g>
      {/* Floret afro */}
      <path
        d="M 22 44 Q 13 40 17 33 Q 14 22 26 21 Q 30 12 41 15 Q 50 8 59 15 Q 70 12 74 21 Q 86 22 83 33 Q 87 40 78 44 Q 70 48 62 44.5 Q 50 49 38 44.5 Q 30 48 22 44 Z"
        fill={FLORET}
        {...S}
      />
      {/* Darker underside of the floret */}
      <path
        d="M 19 38 Q 24 42 31 41 Q 38 45 45 42 Q 52 46 59 42 Q 66 45 72 41 Q 78 42 82 38 Q 84 42 78 44 Q 70 48 62 44.5 Q 50 49 38 44.5 Q 30 48 22 44 Q 17 42 19 38 Z"
        fill={FLORET_DARK}
      />
      {/* Bumpy floret texture */}
      <g fill="none" stroke={OL} strokeWidth="1.3" strokeLinecap="round" opacity="0.45">
        <path d="M 26 29 Q 29 25 33 27" />
        <path d="M 39 22 Q 43 18 47 21" />
        <path d="M 55 22 Q 59 19 63 22" />
        <path d="M 68 29 Q 72 26 76 29" />
        <path d="M 33 36 Q 36 33 40 35" />
        <path d="M 49 32 Q 52 29 56 31" />
        <path d="M 62 37 Q 65 34 69 36" />
      </g>
      <g fill={FLORET_LIT}>
        <circle cx="34" cy="21.5" r="2" />
        <circle cx="52" cy="15.5" r="1.8" />
        <circle cx="70" cy="22" r="1.6" />
      </g>
      {/* Shine */}
      <path d="M 21 31 Q 21 25 27 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M 31 51 Q 30.5 56 30 60" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="30" cy="64" r="1.2" fill="#fff" {...thin(0)} />
    </>
  ),
};
