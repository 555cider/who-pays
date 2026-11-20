import { OL, S, Snack, thin } from '../kit';

const PEEL = '#FF9F2E';
const SHADE = '#F27E14';
const LEAF = '#4CB863';
const BODY = 'M 20 52 A 30 27 0 1 1 80 52 A 30 27 0 1 1 20 52 Z';

/** 귤: a sunny little tangerine with a perky leaf, always winking at you. */
export const tangerine: Snack = {
  persona: { eyes: 'wink', mouth: 'tongue', blush: true, pose: 'wave' },
  silhouette: BODY,
  a: {
    eyes: [
      { x: 43, y: 51 },
      { x: 60, y: 51 },
    ],
    eyeScale: 1.15,
    mouth: { x: 51.5, y: 59.5 },
    blush: [
      { x: 35, y: 58 },
      { x: 68, y: 58 },
    ],
    headTop: { x: 50, y: 26 },
    headR: 21,
    tilt: 0,
    neck: { x: 51, y: 70 },
    ear: { x: 79, y: 50 },
    side: { x: 31, y: 33 },
    sweat: { x: 24, y: 44 },
    shoulders: [
      { x: 21, y: 58 },
      { x: 79, y: 58 },
    ],
    hips: [
      { x: 41, y: 76 },
      { x: 58, y: 76 },
    ],
  },
  body: () => (
    <>
      <path d={BODY} fill={PEEL} {...S} />
      {/* Lower-right shade */}
      <path d="M 78 58 Q 74 74 52 78 Q 34 78 25 68 Q 40 75 56 73 Q 72 70 78 58 Z" fill={SHADE} />
      {/* Peel dimples, kept off the face */}
      <g fill={OL} opacity="0.3">
        <circle cx="29" cy="40" r="0.9" />
        <circle cx="25" cy="49" r="0.9" />
        <circle cx="27" cy="65" r="0.9" />
        <circle cx="36" cy="70" r="0.9" />
        <circle cx="64" cy="71" r="0.9" />
        <circle cx="74" cy="64" r="0.9" />
        <circle cx="76" cy="45" r="0.9" />
        <circle cx="70" cy="35" r="0.9" />
        <circle cx="40" cy="32" r="0.9" />
        <circle cx="60" cy="31" r="0.9" />
      </g>
      {/* Stem nub and leaf */}
      <path d="M 50 25.5 Q 48 22 51 20.5 Q 54 22 52.5 25.5 Z" fill="#7A5A2E" {...thin(1.6)} />
      <path d="M 52 22 Q 58 12 70 15 Q 66 25 52 22 Z" fill={LEAF} {...thin(1.8)} />
      <path d="M 53.5 21.5 Q 60 18 66 16.5" fill="none" stroke="#2F8A47" strokeWidth="1.2" strokeLinecap="round" />
      {/* Shine */}
      <path d="M 27 47 Q 28 38 35 33" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="25.5" cy="53" r="1.4" fill="#fff" {...thin(0)} />
    </>
  ),
};
