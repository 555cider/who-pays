import { S, Snack, thin } from '../kit';

const WHITE = '#FFFFFF';
const SHADE = '#EEE9E0';
const CRISP = '#E8B86A';
const YOLK = '#FFC53D';
const YOLK_SHADE = '#F4A417';
const BODY =
  'M 31 30 Q 41 21 55 25 Q 70 21 77 34 Q 86 44 80 57 Q 85 71 69 76 Q 50 79.5 33 76 Q 16 72 21 57 Q 14 41 31 30 Z';

/** 계란후라이: a laid-back fried egg, sunny yolk for a face, always half asleep. */
export const egg: Snack = {
  persona: { eyes: 'sleepy', mouth: 'smile', blush: true, pose: 'down' },
  silhouette: BODY,
  a: {
    eyes: [
      { x: 44, y: 49 },
      { x: 59, y: 49 },
    ],
    eyeScale: 1.05,
    mouth: { x: 51.5, y: 57 },
    blush: [
      { x: 39, y: 56 },
      { x: 64, y: 56 },
    ],
    headTop: { x: 51, y: 26 },
    headR: 20,
    tilt: -4,
    neck: { x: 51, y: 69 },
    ear: { x: 80, y: 47 },
    side: { x: 31, y: 32 },
    sweat: { x: 26, y: 42 },
    shoulders: [
      { x: 22, y: 60 },
      { x: 80, y: 60 },
    ],
    hips: [
      { x: 41, y: 77 },
      { x: 59, y: 77 },
    ],
  },
  body: () => (
    <>
      <path d={BODY} fill={WHITE} {...S} />
      {/* Crispy lace edge */}
      <path
        d="M 22 60 Q 21 70 33 74 Q 50 77 69 74 Q 81 70 80 61 Q 82 72 69 75.5 Q 50 79 33 75.5 Q 19 72 22 60 Z"
        fill={CRISP}
        opacity="0.7"
      />
      <path d="M 72 26 Q 77 29 78 35" fill="none" stroke={CRISP} strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      <path d="M 24 48 Q 22 55 24 62" fill="none" stroke={SHADE} strokeWidth="3" strokeLinecap="round" />
      {/* Yolk */}
      <circle cx="51.5" cy="52" r="15.5" fill={YOLK} {...S} />
      <path d="M 38 58 Q 44 67.5 56 67 Q 64 66 67 57 Q 67 67 56 68.5 Q 42 69 38 58 Z" fill={YOLK_SHADE} opacity="0.8" />
      {/* Yolk shine */}
      <path d="M 40 44 Q 43 39 48 38" fill="none" stroke="#FFF6D6" strokeWidth="3" strokeLinecap="round" />
      {/* White shine */}
      <path d="M 30 34 Q 36 28 43 27" fill="none" stroke="#E6ECF3" strokeWidth="3" strokeLinecap="round" />
      <circle cx="26.5" cy="38" r="1.3" fill="#E6ECF3" {...thin(0)} />
    </>
  ),
};
