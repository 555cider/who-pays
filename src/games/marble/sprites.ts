/**
 * The machine's parts as pictures drawn once (glows and gradients are costly per frame on a TV box). Each is a square
 * canvas painted around its centre, in units of half its size.
 */

const TAU = Math.PI * 2;
type Ctx = CanvasRenderingContext2D;

const cache = new Map<string, HTMLCanvasElement>();
function sprite(key: string, px: number, paint: (ctx: Ctx) => void): HTMLCanvasElement {
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = px;
    c.height = px;
    const ctx = c.getContext('2d')!;
    ctx.translate(px / 2, px / 2);
    ctx.scale(px / 2, px / 2);
    paint(ctx);
    cache.set(key, c);
  }
  return c;
}

export const disc = (ctx: Ctx, x: number, y: number, r: number) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
};

/** Radial gradient from a highlight at (x, y) out to radius `r1` around the centre */
const radial = (ctx: Ctx, [x, y, r0, r1]: [number, number, number, number], stops: [number, string][]) => {
  const g = ctx.createRadialGradient(x, y, r0, 0, 0, r1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
};

function starPath(ctx: Ctx, r: number, inner = 0.46, n = 5) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const q = i % 2 ? r * inner : r;
    ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
}

export const glow = (color: string) =>
  sprite(`glow${color}`, 96, (c) => {
    c.fillStyle = radial(
      c,
      [0, 0, 0, 1],
      [
        [0, color],
        [0.35, `${color}88`],
        [1, `${color}00`],
      ],
    );
    c.fillRect(-1, -1, 2, 2);
  });

/** Radius of a bulb's socket as a share of half its picture; the rest is halo */
export const BULB = 0.44;
/** A light bulb in a brass socket, its halo included */
export const bulb = (color: string, lit: boolean) =>
  sprite(`bulb${color}${lit}`, 96, (c) => {
    c.fillStyle = radial(
      c,
      [0, 0, 0.2, 1],
      [
        [0, lit ? '#FFF3C4' : `${color}77`],
        [0.4, lit ? `${color}AA` : `${color}22`],
        [1, `${color}00`],
      ],
    );
    c.fillRect(-1, -1, 2, 2);
    disc(c, 0, 0, BULB);
    c.fillStyle = '#3A2410';
    c.fill();
    disc(c, 0, 0, BULB - 0.03);
    c.fillStyle = '#E2B45A';
    c.fill();
    disc(c, 0, 0, 0.33);
    c.fillStyle = radial(
      c,
      [-0.1, -0.12, 0.02, 0.34],
      [
        [0, '#FFFFFF'],
        [lit ? 0.75 : 0.35, lit ? '#FFF6D6' : color],
        [1, lit ? color : '#4B2A7A'],
      ],
    );
    c.fill();
  });

/** A pinball bumper seen from the front: a brass skirt with bulbs, a colored cap, a star */
export const bumper = (color: string, lit: boolean) =>
  sprite(`bumper${color}${lit}`, 256, (c) => {
    disc(c, 0, 0, 0.97);
    c.fillStyle = radial(
      c,
      [0, 0, 0.7, 0.97],
      [
        [0, '#FFE9AE'],
        [0.45, '#D79A35'],
        [0.8, '#8A5516'],
        [1, '#3A2108'],
      ],
    );
    c.fill();
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12;
      disc(c, Math.cos(a) * 0.84, Math.sin(a) * 0.84, 0.062);
      c.fillStyle = lit || i % 2 ? '#FFFBE6' : '#C77B2B';
      c.fill();
    }
    disc(c, 0, 0, 0.7);
    c.fillStyle = '#FFFFFF';
    c.fill();
    disc(c, 0, 0, 0.63);
    c.fillStyle = radial(
      c,
      [-0.18, -0.24, 0.03, 0.66],
      [
        [0, '#FFFFFF'],
        [0.3, color],
        [1, lit ? color : '#5A1F6B'],
      ],
    );
    c.fill();
    starPath(c, 0.42);
    c.fillStyle = lit ? '#FFFFFF' : '#FFF1C4';
    c.fill();
    c.lineWidth = 0.035;
    c.strokeStyle = 'rgba(60, 20, 70, 0.5)';
    c.stroke();
    c.beginPath();
    c.ellipse(-0.16, -0.4, 0.28, 0.11, -0.35, 0, TAU);
    c.fillStyle = 'rgba(255, 255, 255, 0.6)';
    c.fill();
  });

/** Painted on the backboard: rings behind bumpers, rays elsewhere */
export const burst = (color: string, rings: boolean) =>
  sprite(`burst${color}${rings}`, 512, (c) => {
    c.fillStyle = radial(
      c,
      [0, 0, 0.05, 1],
      [
        [0, `${color}66`],
        [0.6, `${color}26`],
        [1, `${color}00`],
      ],
    );
    if (rings) {
      for (const r of [1, 0.72, 0.44]) {
        disc(c, 0, 0, r);
        c.arc(0, 0, r - 0.14, 0, TAU, true);
        c.fill();
      }
      return;
    }
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n;
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 1, a, a + TAU / n / 2);
      c.closePath();
      c.fill();
    }
  });

/** Small painted stars for the backboard, to be tiled */
export const starfield = () =>
  sprite('stars', 512, (c) => {
    const rnd = (i: number) => {
      const v = Math.sin(i * 91.7 + 47.3) * 43758.5453;
      return v - Math.floor(v);
    };
    for (let i = 0; i < 46; i++) {
      c.save();
      c.translate(rnd(i) * 1.9 - 0.95, rnd(i + 100) * 1.9 - 0.95);
      c.rotate(rnd(i + 300));
      c.fillStyle = `rgba(255, 244, 214, ${0.1 + rnd(i + 200) * 0.28})`;
      starPath(c, 0.007 + rnd(i + 400) * 0.016, 0.4, 4);
      c.fill();
      c.restore();
    }
  });

/** Light on the glass, the same for every ball and never turning with it */
export const gloss = () =>
  sprite('gloss', 160, (c) => {
    c.beginPath();
    c.ellipse(-0.4, -0.58, 0.32, 0.15, -0.6, 0, TAU);
    c.fillStyle = 'rgba(255, 255, 255, 0.75)';
    c.fill();
    disc(c, -0.75, -0.2, 0.065);
    c.fillStyle = 'rgba(255, 255, 255, 0.6)';
    c.fill();
    c.beginPath();
    c.arc(0, 0, 0.8, 0.25, 1.35);
    c.lineWidth = 0.09;
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    c.stroke();
  });

export const neonStar = (color: string) =>
  sprite(`neon${color}`, 160, (c) => {
    c.drawImage(glow(color), -1, -1, 2, 2);
    c.lineJoin = 'round';
    for (const [w, s] of [
      [0.17, color],
      [0.07, '#FFFFFF'],
    ] as const) {
      starPath(c, 0.6);
      c.lineWidth = w;
      c.strokeStyle = s;
      c.stroke();
    }
  });

export const lantern = () =>
  sprite('lantern', 192, (c) => {
    c.globalAlpha = 0.55;
    c.drawImage(glow('#FF8A4C'), -1, -1, 2, 2);
    c.globalAlpha = 1;
    c.fillStyle = '#2A1208';
    c.fillRect(-0.22, -0.66, 0.44, 0.12);
    c.fillRect(-0.22, 0.5, 0.44, 0.12);
    c.fillRect(-0.02, -0.95, 0.04, 0.3);
    c.beginPath();
    c.ellipse(0, -0.02, 0.5, 0.56, 0, 0, TAU);
    c.fillStyle = radial(
      c,
      [0, -0.02, 0.05, 0.6],
      [
        [0, '#FFE9A8'],
        [0.45, '#FF7A45'],
        [1, '#C5202F'],
      ],
    );
    c.fill();
    c.strokeStyle = 'rgba(90, 10, 20, 0.45)';
    c.lineWidth = 0.025;
    for (const y of [-0.34, -0.12, 0.1, 0.32]) {
      c.beginPath();
      c.ellipse(0, y, 0.5 * Math.sqrt(1 - (y / 0.6) ** 2), 0.07, 0, 0, Math.PI);
      c.stroke();
    }
    c.fillStyle = '#FFC857';
    c.fillRect(-0.02, 0.62, 0.04, 0.26);
  });

const BAR_PX = 320;
/** Draws a chromed bar along x from `x` to `x + w`, centred on `y` */
export function drawBar(ctx: Ctx, x: number, y: number, w: number, thick: number) {
  const pic = sprite('bar', BAR_PX, (c) => {
    const g = c.createLinearGradient(0, -0.1, 0, 0.1);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.28, '#FFE7A3');
    g.addColorStop(0.5, '#C98A22');
    g.addColorStop(0.62, '#FFF6D0');
    g.addColorStop(1, '#6E420C');
    c.beginPath();
    c.roundRect(-0.99, -0.09, 1.98, 0.18, 0.09);
    c.fillStyle = g;
    c.fill();
    c.lineWidth = 0.014;
    c.strokeStyle = '#3A2108';
    c.stroke();
  });
  const h = BAR_PX * 0.1;
  ctx.drawImage(pic, 0, (BAR_PX - h) / 2, BAR_PX, h, x, y - thick / 2, w, thick);
}

/** A cached picture `pw`×`ph` px, painted around its centre in units of half its height */
function band(key: string, pw: number, ph: number, paint: (ctx: Ctx) => void): HTMLCanvasElement {
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = pw;
    c.height = ph;
    const ctx = c.getContext('2d')!;
    ctx.translate(pw / 2, ph / 2);
    ctx.scale(ph / 2, ph / 2);
    paint(ctx);
    cache.set(key, c);
  }
  return c;
}

/**
 * A spinning bar in neon candy stripes with a lamp at each tip, its halo included. Drawn along x from `-len / 2` to
 * `len / 2` around the origin, `thick` tall without the halo (as tall again with it). One picture per length in bar
 * thicknesses, so stripes and lamps keep their shape.
 */
export function drawArm(ctx: Ctx, len: number, thick: number, color: string) {
  const arm = Math.max(2, Math.round(len / thick)) / 2;
  const pic = band(`arm${color}${arm}`, arm * 4 * 32, 64, (c) => {
    // units: half the picture's height, the body is one tall
    const w = arm * 2;
    c.beginPath();
    c.roundRect(-w, -1, w * 2, 2, 1);
    c.fillStyle = `${color}38`;
    c.fill();
    c.beginPath();
    c.roundRect(-w + 0.5, -0.5, w * 2 - 1, 1, 0.5);
    const g = c.createLinearGradient(0, -0.5, 0, 0.5);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.3, color);
    g.addColorStop(1, '#5A2A06');
    c.fillStyle = g;
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = 'rgba(255, 255, 255, 0.34)';
    for (let x = -w; x < w; x += 1.6) {
      c.beginPath();
      c.moveTo(x, 0.5);
      c.lineTo(x + 0.55, 0.5);
      c.lineTo(x + 1.05, -0.5);
      c.lineTo(x + 0.5, -0.5);
      c.fill();
    }
    c.restore();
    c.lineWidth = 0.08;
    c.strokeStyle = '#3A1C04';
    c.stroke();
    for (const x of [-w + 1, w - 1]) {
      disc(c, x, 0, 0.42);
      c.fillStyle = '#FFFFFF';
      c.fill();
      disc(c, x, 0, 0.26);
      c.fillStyle = '#FFF6C9';
      c.fill();
    }
  });
  // the body is 2·arm·2 − 1 units long; one unit is `thick / 1` across, `len / (4·arm − 1)` along
  const ux = len / (arm * 4 - 1);
  ctx.drawImage(pic, -arm * 2 * ux, -thick, arm * 4 * ux, thick * 2);
}

/**
 * A swirl portal: a dark well with spiral arms. `out` is where balls come out: lighter in the middle, arms the other way.
 * Its picture is twice the well's radius across, halo included.
 */
export const swirl = (color: string, out: boolean) =>
  sprite(`swirl${color}${out}`, 192, (c) => {
    c.fillStyle = radial(
      c,
      [0, 0, 0.3, 1],
      [
        [0, `${color}99`],
        [0.55, `${color}40`],
        [1, `${color}00`],
      ],
    );
    c.fillRect(-1, -1, 2, 2);
    disc(c, 0, 0, 0.6);
    c.fillStyle = radial(
      c,
      [0, 0, 0.02, 0.6],
      out
        ? [
            [0, '#FFFFFF'],
            [0.35, color],
            [1, '#160A33'],
          ]
        : [
            [0, '#05020F'],
            [0.5, '#1B0B3A'],
            [1, color],
          ],
    );
    c.fill();
    c.lineCap = 'round';
    const dir = out ? -1 : 1;
    for (let k = 0; k < 4; k++) {
      for (const [w, col] of [
        [0.12, color],
        [0.05, '#FFFFFF'],
      ] as const) {
        c.beginPath();
        for (let t = 0; t <= 1.001; t += 0.05) {
          const r = 0.1 + 0.48 * t;
          const a = (k * TAU) / 4 + dir * t * 2.4;
          c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        c.lineWidth = w;
        c.strokeStyle = col;
        c.stroke();
      }
    }
    disc(c, 0, 0, 0.6);
    c.lineWidth = 0.07;
    c.strokeStyle = '#FFFFFF';
    c.stroke();
  });

/** Pad body, 3.5 times as long as it is tall: boost green, slow orange */
const PAD_RATIO = 3.5;
export const padColor = (boost: boolean) => (boost ? '#4ADE80' : '#FB923C');
export const pad = (boost: boolean) =>
  band(`pad${boost}`, 448, 128, (c) => {
    const color = padColor(boost);
    const w = PAD_RATIO;
    c.beginPath();
    c.roundRect(-w + 0.04, -0.96, w * 2 - 0.08, 1.92, 0.5);
    const g = c.createLinearGradient(0, -1, 0, 1);
    g.addColorStop(0, `${color}55`);
    g.addColorStop(1, boost ? '#0B3B24' : '#4A1E06');
    c.fillStyle = g;
    c.fill();
    c.lineWidth = 0.16;
    c.strokeStyle = color;
    c.stroke();
    c.beginPath();
    c.roundRect(-w + 0.3, -0.7, w * 2 - 0.6, 1.4, 0.32);
    c.lineWidth = 0.05;
    c.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    c.stroke();
  });
