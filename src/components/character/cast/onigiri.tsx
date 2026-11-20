import { OL, S, Snack, thin } from '../kit';

const RICE = '#FFFFFF';
const SHADE = '#ECE8E1';
const NORI = '#2F3A36';
const BODY = 'M 50 23 Q 57 23 62 30 L 79 59 Q 85 72 73 76.5 Q 50 79 27 76.5 Q 15 72 21 59 L 38 30 Q 43 23 50 23 Z';

/** 주먹밥: a calm, dependable rice ball, wearing its seaweed band like a belt. */
export const onigiri: Snack = {
  persona: { eyes: 'dot', mouth: 'smile', blush: true, pose: 'think' },
  silhouette: BODY,
  a: {
    eyes: [
      { x: 43, y: 51 },
      { x: 60, y: 51 },
    ],
    eyeScale: 1.1,
    mouth: { x: 51.5, y: 58 },
    blush: [
      { x: 36, y: 57 },
      { x: 67, y: 57 },
    ],
    headTop: { x: 50, y: 27 },
    headR: 15,
    tilt: 0,
    neck: { x: 51, y: 64 },
    ear: { x: 70, y: 46 },
    side: { x: 40, y: 32 },
    sweat: { x: 33, y: 41 },
    shoulders: [
      { x: 25, y: 58 },
      { x: 77, y: 58 },
    ],
    hips: [
      { x: 41, y: 77 },
      { x: 58, y: 77 },
    ],
  },
  body: () => (
    <>
      <path d={BODY} fill={RICE} {...S} />
      {/* Rice-grain texture */}
      <g fill="none" stroke={OL} strokeWidth="1.3" strokeLinecap="round" opacity="0.35">
        <path d="M 48 31 Q 50 30 51.5 31.5" />
        <path d="M 39 42 Q 40.5 40.5 42 41" />
        <path d="M 61 39 Q 62.5 38.5 63.5 40" />
        <path d="M 29 56 Q 30.5 54.5 32 55" />
        <path d="M 70 52 Q 71.5 51.5 73 53" />
      </g>
      {/* Seaweed band */}
      <path d="M 22 64 Q 50 66.5 80 64 Q 83 73 73 76.5 Q 50 79 27 76.5 Q 17 73 22 64 Z" fill={NORI} {...S} />
      <path
        d="M 30 69 Q 50 71 70 69"
        fill="none"
        stroke="#56645E"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.8"
      />
      {/* Soft shade along the right edge */}
      <path d="M 66 38 Q 76 52 79 62 Q 74 61 72 57 Q 68 47 66 38 Z" fill={SHADE} />
      {/* Shine */}
      <path d="M 31 50 Q 35 41 41 33" fill="none" stroke="#E6ECF3" strokeWidth="3" strokeLinecap="round" />
      <circle cx="28.5" cy="55" r="1.3" fill="#E6ECF3" {...thin(0)} />
    </>
  ),
};
