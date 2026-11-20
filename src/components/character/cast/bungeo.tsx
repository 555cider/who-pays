import { OL, S, Snack, thin } from '../kit';

const CRUST = '#EBAE57';
const SHADE = '#DB9440';
const DARK = '#B8722C';
const BODY = 'M 23 55 Q 24 33 48 30 Q 70 28 79 46 Q 82 53 80 60 Q 74 77 50 77 Q 27 77 23 63 Z';

/** 붕어빵: a cheeky fish-shaped street bread, tail flicking behind, scales pressed in by the mold. */
export const bungeo: Snack = {
  persona: { eyes: 'sly', mouth: 'tongueOut', pose: 'hips' },
  silhouette: BODY,
  a: {
    eyes: [
      { x: 44, y: 51 },
      { x: 61, y: 51 },
    ],
    eyeScale: 1.1,
    mouth: { x: 52.5, y: 59.5 },
    blush: [
      { x: 36, y: 58 },
      { x: 69, y: 58 },
    ],
    headTop: { x: 52, y: 27 },
    headR: 19,
    tilt: 0,
    neck: { x: 52, y: 70 },
    ear: { x: 79, y: 50 },
    side: { x: 33, y: 33 },
    sweat: { x: 27, y: 44 },
    shoulders: [
      { x: 24, y: 60 },
      { x: 79, y: 59 },
    ],
    hips: [
      { x: 41, y: 76 },
      { x: 58, y: 76 },
    ],
  },
  back: () => (
    <>
      {/* Tail fanning out at the back */}
      <path d="M 26 54 Q 16 46 8 38 Q 5 47 9 55 Q 5 63 8 72 Q 16 64 26 60 Z" fill={CRUST} {...S} />
      <g fill="none" stroke={DARK} strokeWidth="1.3" strokeLinecap="round" opacity="0.7">
        <path d="M 22 54 Q 15 48 11 44" />
        <path d="M 22 57 L 11 57" />
        <path d="M 22 60 Q 15 64 11 68" />
      </g>
      {/* Dorsal fin */}
      <path d="M 36 33 Q 40 22 50 21 Q 58 21 62 30 Z" fill={CRUST} {...S} />
      <g fill="none" stroke={DARK} strokeWidth="1.2" strokeLinecap="round" opacity="0.7">
        <path d="M 44 30 L 44 25" />
        <path d="M 51 29 L 51 23.5" />
        <path d="M 57 30 L 57.5 26" />
      </g>
    </>
  ),
  body: () => (
    <>
      <path d={BODY} fill={CRUST} {...S} />
      {/* Toasty underside */}
      <path d="M 25 64 Q 32 74 50 74.5 Q 70 74 78 62 Q 74 76 50 76 Q 28 76 25 64 Z" fill={SHADE} />
      {/* Scale marks on the back half */}
      <g fill="none" stroke={OL} strokeWidth="1.3" strokeLinecap="round" opacity="0.45">
        <path d="M 28 46 Q 31 49 34 46" />
        <path d="M 28 53 Q 31 56 34 53" />
        <path d="M 31 40 Q 34 43 37 40" />
        <path d="M 37 37 Q 40 40 43 37" />
        <path d="M 28 60 Q 31 63 34 60" />
      </g>
      {/* Side fin */}
      <path d="M 40 66 Q 44 71 50 69" fill="none" stroke={DARK} strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />
      {/* Gill line near the snout */}
      <path d="M 72 41 Q 75 47 73 53" fill="none" stroke={OL} strokeWidth="1.3" strokeLinecap="round" opacity="0.45" />
      {/* Shine */}
      <path d="M 47 34 Q 58 32 66 36" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.85" />
      <circle cx="70.5" cy="38.5" r="1.3" fill="#fff" {...thin(0)} />
    </>
  ),
};
