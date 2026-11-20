import { OL, Rope, S, Snack, thin } from '../kit';

const CARTON = '#FFFFFF';
const ROOF = '#E9EEF5';
const PANEL = '#8EC5F0';
const PANEL_DARK = '#6AA9DD';
const BODY = 'M 27 41 L 33 28 L 67 28 L 73 41 L 73 75 Q 73 77 71 77 L 29 77 Q 27 77 27 75 Z';

/** 우유: a neat, polite little milk carton with a straw, sitting up straight. */
export const milk: Snack = {
  persona: { eyes: 'neat', mouth: 'tiny', blush: true, pose: 'wave' },
  silhouette: BODY,
  a: {
    eyes: [
      { x: 43, y: 52 },
      { x: 59, y: 52 },
    ],
    eyeScale: 1.1,
    mouth: { x: 51, y: 59.5 },
    blush: [
      { x: 35.5, y: 58.5 },
      { x: 66.5, y: 58.5 },
    ],
    headTop: { x: 50, y: 24 },
    headR: 18,
    tilt: 0,
    neck: { x: 51, y: 66 },
    ear: { x: 72, y: 47 },
    side: { x: 33, y: 29 },
    sweat: { x: 31, y: 46 },
    shoulders: [
      { x: 28, y: 58 },
      { x: 72, y: 58 },
    ],
    hips: [
      { x: 41, y: 76 },
      { x: 59, y: 76 },
    ],
  },
  back: () => (
    <>
      {/* Bendy straw poking out of the top */}
      <Rope d="M 61 30 L 63 14 Q 64 9 69 8 L 74 7" w={3.2} color="#FF9BB0" />
      <path d="M 62.6 18 L 63.4 16" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" />
    </>
  ),
  body: () => (
    <>
      <path d={BODY} fill={CARTON} {...S} />
      {/* Gable roof panel and folded fin */}
      <path d="M 27 41 L 33 28 L 67 28 L 73 41 Z" fill={ROOF} {...S} />
      <rect x="31" y="23" width="38" height="5" rx="1.5" fill={CARTON} {...thin(1.8)} />
      <path d="M 50 28 L 50 41" stroke={OL} strokeWidth="1.2" strokeLinecap="round" opacity="0.35" />
      {/* Light-blue lower panel with a wave edge */}
      <path
        d="M 27 65 Q 33 62 39 65 Q 45 68 51 65 Q 57 62 63 65 Q 69 68 73 65 L 73 75 Q 73 77 71 77 L 29 77 Q 27 77 27 75 Z"
        fill={PANEL}
      />
      <path d="M 28 73 L 72 73 L 72 75 Q 72 76 71 76 L 29 76 Q 28 76 28 75 Z" fill={PANEL_DARK} />
      <path d={BODY} fill="none" {...S} />
      {/* Side shade and shine */}
      <path d="M 70 43 L 70 63" stroke="#E6ECF3" strokeWidth="3" strokeLinecap="round" />
      <path d="M 31 45 L 31 56" stroke="#E6ECF3" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
};
