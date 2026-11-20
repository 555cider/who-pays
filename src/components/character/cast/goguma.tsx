import { OL, Rope, S, Snack, thin } from '../kit';

const SKIN = '#9B3F68';
const SKIN_SHADE = '#7A2C51';
const FLESH = '#FFD25E';
const FLESH_SHADE = '#F4B63E';
const BODY = 'M 50 21 Q 70 22 77 44 Q 82 64 72 74 Q 50 81 28 74 Q 18 64 23 44 Q 30 22 50 21 Z';

/** 군고구마: a cozy roasted sweet potato split open on top, golden inside, steaming like a grandma's hug. */
export const goguma: Snack = {
  persona: { eyes: 'cozy', mouth: 'warm', blush: true, pose: 'down' },
  silhouette: BODY,
  a: {
    eyes: [
      { x: 43, y: 51 },
      { x: 60, y: 51 },
    ],
    eyeScale: 1.1,
    mouth: { x: 51.5, y: 59 },
    blush: [
      { x: 36, y: 58 },
      { x: 67, y: 58 },
    ],
    headTop: { x: 50, y: 25 },
    headR: 21,
    tilt: 0,
    neck: { x: 51, y: 70 },
    ear: { x: 78, y: 50 },
    side: { x: 31, y: 32 },
    sweat: { x: 24, y: 44 },
    shoulders: [
      { x: 22, y: 58 },
      { x: 78, y: 58 },
    ],
    hips: [
      { x: 41, y: 76 },
      { x: 58, y: 76 },
    ],
  },
  back: () => (
    <>
      {/* Root tip curling off the top */}
      <Rope d="M 49 23 Q 47 16 52 13" w={2.2} color={SKIN} />
      {/* Steam rising from the crack */}
      <g fill="none" stroke="#C9D6E3" strokeWidth="2" strokeLinecap="round" opacity="0.9">
        <path d="M 66 22 Q 70 17 66 13 Q 62 9 66 4" />
        <path d="M 36 22 Q 33 18 36 15" />
      </g>
    </>
  ),
  body: () => (
    <>
      <path d={BODY} fill={SKIN} {...S} />
      {/* Skin shade on the lower right */}
      <path d="M 77 46 Q 81 64 72 73 Q 60 78 46 78 Q 66 72 73 58 Q 76 52 77 46 Z" fill={SKIN_SHADE} />
      {/* Golden flesh showing through the split skin */}
      <path
        d="M 29 42 L 33 35 L 37 39 L 42 32 L 47 37 L 52 30 L 57 36 L 62 31 L 66 37 L 71 34 L 73 42 Q 77 57 70 66 Q 51 73 32 66 Q 25 57 29 42 Z"
        fill={FLESH}
        {...thin(1.8)}
      />
      <path d="M 31 63 Q 51 70 70 63 Q 68 66 66 67 Q 51 72 35 67 Q 32 65 31 63 Z" fill={FLESH_SHADE} />
      {/* Charred skin streaks */}
      <g fill="none" stroke={OL} strokeWidth="1.4" strokeLinecap="round" opacity="0.5">
        <path d="M 25 60 Q 27 66 31 70" />
        <path d="M 74 70 Q 70 73 64 74" />
        <path d="M 42 74 Q 48 75.5 54 75" />
      </g>
      {/* Shine on the flesh */}
      <path d="M 32 54 Q 32 47 35 43" fill="none" stroke="#FFF4C8" strokeWidth="3" strokeLinecap="round" />
      <path d="M 27 37 Q 31 29 38 25" fill="none" stroke="#C86A93" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
};
