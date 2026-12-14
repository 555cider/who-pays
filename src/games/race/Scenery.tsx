import React, { memo, useMemo } from 'react';
import { STAGE_THEMES } from '../stage/themes';
import type { Track } from './track';

/**
 * The alley the runners pass: houses, stalls, a cheering crowd behind the barrier, the track and the heads of the
 * people in front of us. Every layer is one picture repeated sideways; the game slides it by `speed` × the distance
 * run (transform only), so the near ones pass faster than the far ones.
 */

const WARM = '#FFD27A';
const AWNINGS = STAGE_THEMES.race.awnings;
/** Deterministic scatter, so the alley is the same on every visit */
const rnd = (i: number) => {
  const v = Math.sin(i * 91.7 + 47.3) * 24634.6345;
  return v - Math.floor(v);
};
const times = (n: number, fn: (i: number) => string) => Array.from({ length: n }, (_, i) => fn(i)).join('');

const HOUSE_W = 1500;
const HOUSE_H = 225;
const houses = () => {
  const widths = [190, 140, 230, 170, 150, 210, 180, 230];
  let x = 0;
  return widths
    .map((w, i) => {
      const left = x;
      x += w;
      const h = 168 + Math.round(rnd(i + 3) * 42);
      const top = HOUSE_H - h;
      const tone = ['#1B1640', '#221A4A', '#191338'][i % 3];
      const roof =
        i % 2
          ? `<path d="M${left - 5} ${top + 4} l14 -13 H${left + w - 9} l14 13 Z" fill="#100B28"/>`
          : `<rect x="${left}" y="${top - 5}" width="${w}" height="8" fill="#100B28"/>`;
      const cols = Math.floor(w / 42);
      const windows = times(cols * 2, (k) => {
        const lit = rnd(i * 17 + k) > 0.45;
        const wx = left + 14 + (k % cols) * 42;
        const wy = top + 16 + Math.floor(k / cols) * 32;
        return `<rect x="${wx}" y="${wy}" width="18" height="20" rx="2" fill="${lit ? '#FFC766' : '#2E2560'}" opacity="${lit ? 0.75 : 1}"/>`;
      });
      return `<rect x="${left}" y="${top}" width="${w + 1}" height="${h}" fill="${tone}"/>${roof}${windows}`;
    })
    .join('');
};

const STALL_W = 1680;
const STALL_H = 215;
const SIGNS = ['떡볶이', '붕어빵', '어묵', '호떡', '만두', '군고구마'];
const stall = (x: number, w: number, color: string, sign: string, seed: number) => {
  const h = 158;
  const top = STALL_H - h;
  const n = 6;
  const scallop = (w * 1.04) / n;
  const topAt = (i: number) => x + w * 0.06 + (i * w * 0.88) / n;
  const hemAt = (i: number) => x - w * 0.02 + (i * w * 1.04) / n;
  const awning = times(
    n,
    (i) =>
      `<path d="M${topAt(i)} ${top} H${topAt(i + 1)} L${hemAt(i + 1)} ${top + 42} a${scallop / 2} ${scallop * 0.4} 0 0 1 ${-scallop} 0 Z" fill="${i % 2 ? '#F3E6CC' : color}"/>`,
  );
  // lanterns under the awning, pots and a steamer on the counter
  const lanterns = times(3, (i) => {
    const lx = x + w * (0.24 + i * 0.26);
    return `<circle cx="${lx}" cy="${top + 74}" r="20" fill="${WARM}" opacity="0.28"/><ellipse cx="${lx}" cy="${top + 74}" rx="9" ry="11" fill="#FF8A3D"/><ellipse cx="${lx}" cy="${top + 74}" rx="4.5" ry="10" fill="#FFD27A"/>`;
  });
  const pots = times(4, (i) => {
    const px = x + w * (0.16 + i * 0.2);
    const tall = 14 + rnd(seed + i) * 14;
    return `<rect x="${px}" y="${top + 108 - tall}" width="${w * 0.13}" height="${tall}" rx="4" fill="${['#8C3B2E', '#B98A4A', '#54456E'][(seed + i) % 3]}"/><ellipse cx="${px + w * 0.065}" cy="${top + 108 - tall}" rx="${w * 0.065}" ry="4" fill="#FFE9BF"/>`;
  });
  const signW = sign.length * 24 + 26;
  return `<rect x="${x + w * 0.06}" y="${top + 30}" width="${w * 0.88}" height="84" fill="#B57A3C"/>
<rect x="${x + w * 0.06}" y="${top + 30}" width="${w * 0.88}" height="84" fill="url(#in)"/>${lanterns}${pots}
<rect x="${x}" y="${top + 106}" width="${w}" height="${h - 106}" rx="4" fill="#3A1F3D"/><rect x="${x}" y="${top + 106}" width="${w}" height="8" fill="${WARM}" opacity="0.75"/>
<rect x="${x + w * 0.02}" y="${top + 30}" width="8" height="80" fill="#1B1026"/><rect x="${x + w * 0.95}" y="${top + 30}" width="8" height="80" fill="#1B1026"/>${awning}
<rect x="${x + w / 2 - signW / 2}" y="${top - 34}" width="${signW}" height="36" rx="7" fill="#23123A" stroke="${WARM}" stroke-width="3"/>
<text x="${x + w / 2}" y="${top - 8}" text-anchor="middle" font-family="'Malgun Gothic','Noto Sans KR',sans-serif" font-size="23" font-weight="900" fill="#FFE7B0">${sign}</text>`;
};
const stalls = () =>
  `<defs><linearGradient id="in" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE39A" stop-opacity=".85"/><stop offset="1" stop-color="#FFB45A" stop-opacity=".35"/></linearGradient></defs>` +
  times(SIGNS.length, (i) => stall(24 + i * 280, 228, AWNINGS[i % 4], SIGNS[i], i * 5));

const CROWD_W = 1180;
const CROWD_H = 96;
const SKIN = ['#F3C79B', '#E9B587', '#FFD9B0', '#D99F72'];
const SHIRT = ['#4B6CC9', '#B4536E', '#3F8F7B', '#8C62C4', '#C98A3A', '#5A6488'];
const HAIR = ['#2A1B2E', '#3B2330', '#1E1A33', '#5A3324'];
const crowd = (row: 0 | 1) => {
  const n = row ? 22 : 19;
  const step = CROWD_W / n;
  return times(n, (i) => {
    const k = i + row * 40;
    const x = step * (i + 0.5) + (rnd(k) - 0.5) * 12;
    const y = (row ? 46 : 30) + rnd(k + 9) * 9;
    const shirt = SHIRT[(i * 5 + row * 2) % SHIRT.length];
    const skin = SKIN[(i * 3 + row) % SKIN.length];
    const up = rnd(k + 20);
    const arms =
      up > 0.5
        ? `<path d="M${x - 15} ${y + 24} L${x - 22} ${y - 8}" stroke="${shirt}" stroke-width="7" stroke-linecap="round"/><circle cx="${x - 22}" cy="${y - 11}" r="4.5" fill="${skin}"/>` +
          (up > 0.75
            ? `<path d="M${x - 22} ${y - 12} V${y - 34}" stroke="#E9DCC3" stroke-width="2.5"/><path d="M${x - 22} ${y - 34} l17 5 l-17 6 Z" fill="${AWNINGS[i % 4]}"/>`
            : '')
        : '';
    return `${arms}<path d="M${x - 19} 96 V${y + 30} a19 15 0 0 1 38 0 V96 Z" fill="${shirt}"/><circle cx="${x}" cy="${y}" r="14" fill="${skin}"/><path d="M${x - 15} ${y} a15 15 0 0 1 30 0 q-15 -9 -30 0 Z" fill="${HAIR[(i + row) % 4]}"/><circle cx="${x - 4}" cy="${y + 2}" r="1.7" fill="#2A1B2E"/><circle cx="${x + 6}" cy="${y + 2}" r="1.7" fill="#2A1B2E"/><ellipse cx="${x + 1}" cy="${y + 7.5}" rx="3.4" ry="2.6" fill="#8A2F3A"/>`;
  });
};

const BARRIER_W = 640;
const BARRIER_H = 34;
const barrier = () =>
  '<rect width="640" height="34" fill="#171030"/>' +
  times(8, (i) => {
    const x = i * 80;
    return `<rect x="${x + 2}" y="5" width="76" height="27" rx="3" fill="${['#2B2358', '#3A2A6C'][i % 2]}"/><path d="M${x + 40} 10 l2.8 5.8 6.4 .8 -4.7 4.4 1.2 6.3 -5.7 -3.1 -5.7 3.1 1.2 -6.3 -4.7 -4.4 6.4 -.8 Z" fill="${WARM}" opacity=".75"/>`;
  }) +
  `<rect width="640" height="6" rx="2" fill="#E9DCC3"/><rect y="31" width="640" height="3" fill="#120C24"/>`;

const FRONT_W = 1240;
const FRONT_H = 70;
/** Backs of the people in front of us */
const front = () =>
  times(13, (i) => {
    const x = (FRONT_W / 13) * (i + 0.5) + (rnd(i + 70) - 0.5) * 24;
    const y = 26 + rnd(i + 80) * 12;
    const bun = i % 4 === 1 ? `<circle cx="${x}" cy="${y - 20}" r="8"/>` : '';
    return `<g fill="#0D0820"><path d="M${x - 36} 70 q0 -24 26 -26 h20 q26 2 26 26 Z"/><circle cx="${x}" cy="${y}" r="19"/>${bun}</g><path d="M${x - 15} ${y - 13} a19 19 0 0 1 30 0" fill="none" stroke="#FFB25E" stroke-width="2" opacity=".5"/>`;
  });

/** Patches of lamplight and scuffs on the ground */
const GROUND_W = 1300;
const GROUND_H = 360;
const ground = () =>
  `<defs><radialGradient id="p"><stop offset="0" stop-color="#FFD08A" stop-opacity=".42"/><stop offset="1" stop-color="#FFD08A" stop-opacity="0"/></radialGradient></defs>` +
  times(2, (i) => `<ellipse cx="${325 + i * 650}" cy="120" rx="300" ry="150" fill="url(#p)"/>`) +
  times(34, (i) => {
    const w = 26 + rnd(i + 200) * 70;
    return `<rect x="${rnd(i + 130) * (GROUND_W - 100)}" y="${8 + rnd(i + 160) * 344}" width="${w}" height="3" rx="1.5" fill="${i % 3 ? '#5A1C22' : '#FFC79A'}" opacity="${i % 3 ? 0.5 : 0.32}"/>`;
  });

const STREAK_W = 1500;
const STREAK_H = 400;
const streaks = () =>
  times(13, (i) => {
    const w = 130 + rnd(i + 300) * 240;
    return `<rect x="${rnd(i + 330) * (STREAK_W - w)}" y="${(i + rnd(i + 360)) * (STREAK_H / 13)}" width="${w}" height="${i % 3 ? 2 : 3.5}" rx="2" fill="#FFF4DC" opacity="${0.25 + rnd(i + 390) * 0.4}"/>`;
  });

const picture = (w: number, h: number, body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${body}</svg>`)}")`;

const PICTURES = {
  houses: picture(HOUSE_W, HOUSE_H, houses()),
  stalls: picture(STALL_W, STALL_H, stalls()),
  crowdBack: picture(CROWD_W, CROWD_H, crowd(0)),
  crowdFront: picture(CROWD_W, CROWD_H, crowd(1)),
  barrier: picture(BARRIER_W, BARRIER_H, barrier()),
  front: picture(FRONT_W, FRONT_H, front()),
  ground: picture(GROUND_W, GROUND_H, ground()),
  streaks: picture(STREAK_W, STREAK_H, streaks()),
  curb: picture(
    96,
    12,
    '<rect width="96" height="12" fill="#F3E6CC"/><path d="M0 12 L6 0 H54 L48 12 Z" fill="#E5484D"/><rect y="10" width="96" height="2" fill="#000" opacity=".3"/>',
  ),
};

export interface MovingLayer {
  el: HTMLDivElement;
  /** Px the layer slides per px the near edge of the track slides */
  speed: number;
  /** It repeats after this many px */
  tile: number;
  /** Only seen at speed */
  fast?: boolean;
}

/** One repeating picture `height` px tall with its top at `top`; registers itself with the game's frame loop */
const Layer: React.FC<{
  layers: React.RefObject<Map<string, MovingLayer>>;
  name: keyof typeof PICTURES;
  id?: string;
  /** Picture's own size and its height on the stage */
  size: [number, number];
  height: number;
  /** Stage px per picture unit sideways (default: as tall as it is) */
  stretch?: number;
  top: number;
  width: number;
  speed: number;
  fast?: boolean;
  className?: string;
}> = ({ layers, name, id = name, size, height, stretch, top, width, speed, fast, className }) => {
  const tile = size[0] * (stretch ?? height / size[1]);
  return (
    <div
      ref={(el) => {
        if (el) layers.current.set(id, { el, speed, tile, fast });
        else layers.current.delete(id);
      }}
      className="race-layer"
      style={{ top, height, width: width + tile }}
    >
      <div
        className={`w-full h-full ${className ?? ''}`}
        style={{ backgroundImage: PICTURES[name], backgroundSize: `${tile}px ${height}px` }}
      />
    </div>
  );
};

export const Scenery: React.FC<{ track: Track; layers: React.RefObject<Map<string, MovingLayer>> }> = memo(
  ({ track: k, layers }) => {
    const { pic, w, u } = k;
    const crowdH = CROWD_H * pic * 0.92;
    const barrierH = BARRIER_H * Math.max(pic, 0.8) * 0.9;
    const curbFar = 9 * Math.max(u, 0.8);
    const curbNear = 14 * Math.max(u, 0.8);
    const base = k.top - curbFar;
    const roadH = k.bottom - k.top;
    const lines = useMemo(() => k.lanes.slice(1), [k]);
    return (
      <div className="absolute inset-0" aria-hidden>
        <Layer
          layers={layers}
          name="houses"
          size={[HOUSE_W, HOUSE_H]}
          height={HOUSE_H * pic}
          top={k.horizon + 22 * pic - HOUSE_H * pic}
          width={w}
          speed={0.16}
        />
        <Layer
          layers={layers}
          name="stalls"
          size={[STALL_W, STALL_H]}
          height={STALL_H * pic}
          top={k.horizon + 24 * pic - STALL_H * pic}
          width={w}
          speed={0.42}
        />
        <Layer
          layers={layers}
          name="crowdBack"
          size={[CROWD_W, CROWD_H]}
          height={crowdH}
          top={base - crowdH - barrierH * 0.15}
          width={w}
          speed={0.62}
          className="race-cheer"
        />
        <Layer
          layers={layers}
          name="crowdFront"
          size={[CROWD_W, CROWD_H]}
          height={crowdH}
          top={base - crowdH + barrierH * 0.1}
          width={w}
          speed={0.68}
          className="race-cheer race-cheer-late"
        />
        <div className="race-road" style={{ top: k.top, height: roadH }}>
          {lines.map((l, i) => (
            <div key={i} className="race-line" style={{ top: l.top - k.top, height: Math.max(1.5, 3 * u * l.scale) }} />
          ))}
        </div>
        <Layer
          layers={layers}
          name="ground"
          size={[GROUND_W, GROUND_H]}
          height={roadH}
          stretch={Math.max(pic, 0.7)}
          top={k.top}
          width={w}
          speed={0.88}
        />
        <Layer
          layers={layers}
          name="barrier"
          size={[BARRIER_W, BARRIER_H]}
          height={barrierH}
          top={base - barrierH}
          width={w}
          speed={0.74}
        />
        <Layer
          layers={layers}
          name="curb"
          id="curbFar"
          size={[96, 12]}
          height={curbFar}
          top={base}
          width={w}
          speed={0.76}
        />
        <div className="race-apron" style={{ top: k.bottom }} />
        <Layer
          layers={layers}
          name="curb"
          id="curbNear"
          size={[96, 12]}
          height={curbNear}
          top={k.bottom}
          width={w}
          speed={1}
        />
        <Layer
          layers={layers}
          name="front"
          size={[FRONT_W, FRONT_H]}
          height={FRONT_H * Math.max(u, 0.75)}
          top={k.h - FRONT_H * Math.max(u, 0.75) * 0.92}
          width={w}
          speed={1.3}
        />
      </div>
    );
  },
);

/** Streaks of air over the track, faded in by speed */
export const Streaks: React.FC<{ track: Track; layers: React.RefObject<Map<string, MovingLayer>> }> = memo(
  ({ track: k, layers }) => (
    <Layer
      layers={layers}
      name="streaks"
      size={[STREAK_W, STREAK_H]}
      height={k.bottom - k.top}
      stretch={Math.max(k.u, 0.7)}
      top={k.top}
      width={k.w}
      speed={2.1}
      fast
    />
  ),
);

/** The gate's banner: FINISH on cloth, bulbs around it */
export const GateBanner: React.FC<{ w: number; h: number }> = memo(({ w, h }) => (
  <svg viewBox="0 0 350 78" width={w} height={h} className="block overflow-visible" aria-hidden>
    <defs>
      <linearGradient id="race-cloth" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FF5A5F" />
        <stop offset="1" stopColor="#B3202F" />
      </linearGradient>
    </defs>
    <rect x="-6" y="-6" width="362" height="90" rx="16" fill="#2A1236" />
    <rect width="350" height="78" rx="11" fill="url(#race-cloth)" />
    {Array.from({ length: 2 }, (_, row) =>
      Array.from({ length: 35 }, (_, i) => (
        <rect
          key={`${row}-${i}`}
          x={i * 10}
          y={row ? (i % 2 ? 68 : 58) : i % 2 ? 10 : 0}
          width="10"
          height="10"
          fill="#FFF6E2"
        />
      )),
    )}
    <text
      x="175"
      y="53"
      textAnchor="middle"
      fontSize="42"
      fontWeight="900"
      letterSpacing="7"
      fill="#FFF6E2"
      stroke="#6E0F1E"
      strokeWidth="6"
      paintOrder="stroke"
    >
      FINISH
    </text>
    {Array.from({ length: 13 }, (_, i) => (
      <circle key={i} cx={5 + i * 28.3} cy="-6" r="5" fill="#FFE9A8" stroke="#E89B2D" strokeWidth="2" />
    ))}
  </svg>
));
