import { OL, Rope, S, Snack, thin } from '../kit';

const SKIN = '#E6BE80';
const SHADE = '#CFA062';
const SPECK = '#B9884E';
const LEAF = '#7CC35B';

const SIL =
  'M 20 58 Q 16 38 30 30 Q 40 23 52 26 Q 64 24 74 33 Q 85 44 81 60 Q 80 73 64 76 Q 50 79 36 76 Q 20 73 20 58 Z';

/** 감자: a lumpy goofy potato with a little sprout, happy to be anywhere. */
export const potato: Snack = {
  persona: { eyes: 'wide', mouth: 'tongueOut', blush: true, pose: 'cheer' },
  silhouette: SIL,
  a: {
    eyes: [
      { x: 43, y: 50 },
      { x: 60, y: 50 },
    ],
    eyeScale: 1.12,
    mouth: { x: 51.5, y: 59 },
    blush: [
      { x: 34.5, y: 58 },
      { x: 68.5, y: 58 },
    ],
    headTop: { x: 51, y: 26 },
    headR: 20,
    tilt: -4,
    neck: { x: 51, y: 70 },
    ear: { x: 80, y: 47 },
    side: { x: 31, y: 31 },
    sweat: { x: 24, y: 44 },
    shoulders: [
      { x: 21, y: 57 },
      { x: 80.5, y: 57 },
    ],
    hips: [
      { x: 41, y: 76 },
      { x: 58, y: 76 },
    ],
  },
  back: (c) =>
    !c.hat && (
      <>
        {/* Sprout */}
        <Rope d="M 52 27 Q 51 21 54 17" w={1.8} color={LEAF} />
        <path d="M 54 18 Q 56 10 64 11 Q 63 18 54 18 Z" fill={LEAF} {...thin(1.8)} />
        <path d="M 53 20 Q 47 14 43 17 Q 46 22 53 20 Z" fill={LEAF} {...thin(1.8)} />
      </>
    ),
  body: () => (
    <>
      <path d={SIL} fill={SKIN} {...S} />
      {/* Belly shade */}
      <path
        d="M 22 63 Q 28 73 40 74.5 Q 52 76.5 64 74 Q 77 71 80 62 Q 80 73 64 76 Q 50 79 36 76 Q 21 73 22 63 Z"
        fill={SHADE}
      />
      {/* Eye-dimples and specks */}
      <g fill="none" stroke={OL} strokeWidth="1.3" strokeLinecap="round" opacity="0.5">
        <path d="M 66 34 Q 68.5 36.5 71 35" />
        <path d="M 26 66 Q 28.5 68 31 66.5" />
        <path d="M 72 67 Q 74 64.5 76.5 65" />
      </g>
      <g fill={SPECK}>
        <circle cx="35" cy="34" r="1" />
        <circle cx="62" cy="68" r="1" />
        <circle cx="76" cy="50" r="0.9" />
        <circle cx="42" cy="69" r="0.9" />
      </g>
      {/* Shine */}
      <path d="M 25 49 Q 25.5 40 32 35" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="24.5" cy="54" r="1.3" fill="#fff" {...thin(0)} />
    </>
  ),
};
