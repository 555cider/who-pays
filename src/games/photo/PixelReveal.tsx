import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../utils/motion';
import { useGameLoop, useLatest } from '../shared/hooks';

export type PixelRevealMode = 'zoom-pixel' | 'pixel';

interface PixelRevealProps {
  blob: Blob;
  /** 0 = hardest (zoomed in + coarse mosaic), 1 = full image, clear. Read every animation frame until `revealed`. */
  level: () => number;
  /** Point to zoom into at level 0, normalized 0..1 over the image (default center) */
  focus?: { x: number; y: number };
  /** 'zoom-pixel' (default): 확대 사진 + mosaic. 'pixel': mosaic only. */
  mode?: PixelRevealMode;
  /** Flip to true to play a quick transition to fully clear plus a flash (instant under reduced motion) */
  revealed?: boolean;
  /** Must position the box: the canvas and the frame fill it */
  className?: string;
  alt?: string;
}

/** Blocks across the short edge of the visible area at level 0 */
const MIN_BLOCKS = 7;
/** Sharpening curve exponent: keeps early levels hard, detail arrives near the end */
const PIXEL_EASE = 2.2;
/** Zoom factor at level 0 */
const MAX_ZOOM = 4.5;
/** Zoom-out is done by this level, so it leads and the sharpening finishes last */
const ZOOM_END = 0.7;
const REVEAL_MS = 400;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Block count across the visible short edge for a level, or Infinity for "draw as is" */
function blocksForLevel(level: number, maxBlocks: number): number {
  const l = clamp01(level);
  if (l >= 0.999) return Infinity;
  // tiny crops still get the coarsest mosaic instead of showing the original
  if (maxBlocks <= MIN_BLOCKS) return MIN_BLOCKS;
  const e = Math.pow(l, PIXEL_EASE);
  // geometric interpolation: each step multiplies detail, so the image doesn't "pop" at the end
  const b = Math.round(MIN_BLOCKS * Math.pow(maxBlocks / MIN_BLOCKS, e));
  return b >= maxBlocks ? Infinity : b;
}

/** Zoom factor for a level: MAX_ZOOM at 0, 1 from ZOOM_END on (smoothstep in log space) */
function zoomForLevel(level: number): number {
  const t = clamp01(level / ZOOM_END);
  const s = t * t * (3 - 2 * t);
  return Math.pow(MAX_ZOOM, 1 - s);
}

async function decodeBlob(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob);
    } catch {
      // fall back to <img>
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Canvas that shows `blob` zoomed into `focus` and mosaic-pixelated, opening up as `level` rises.
 * The image is decoded once per blob; level changes only redraw (skipped when nothing visible
 * changed). Fits (contain) the box, crisp on high-DPI.
 */
export const PixelReveal: React.FC<PixelRevealProps> = ({
  blob,
  level,
  focus,
  mode = 'zoom-pixel',
  revealed = false,
  className = '',
  alt = '사진',
}) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const smallRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<ImageBitmap | HTMLImageElement | null>(null);
  const lastKeyRef = useRef('');
  /** Level last drawn (start point of the reveal transition) */
  const shownRef = useRef(0);
  /** True while the reveal transition owns the canvas */
  const animRef = useRef(false);
  const [ready, setReady] = useState(0);
  const [broken, setBroken] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0, dpr: 1 });

  const fx = clamp01(focus?.x ?? 0.5);
  const fy = clamp01(focus?.y ?? 0.5);

  // latest inputs for draw(), so the reveal loop always sees current values
  const inputs = useLatest({ size, mode, fx, fy, level, revealed });

  const draw = (lv: number) => {
    shownRef.current = lv;
    const canvas = canvasRef.current;
    const img = imgRef.current;
    const { size: sz, mode: md, fx: px, fy: py } = inputs.current;
    if (!canvas || !img || !sz.w || !sz.h) {
      lastKeyRef.current = '';
      return;
    }
    const cw = Math.max(1, Math.round(sz.w * sz.dpr));
    const ch = Math.max(1, Math.round(sz.h * sz.dpr));
    const iw = 'naturalWidth' in img ? img.naturalWidth : img.width;
    const ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
    if (!iw || !ih) return;

    // contain-fit rect in device pixels (the crop keeps the image's aspect, so this rect never moves)
    const scale = Math.min(cw / iw, ch / ih);
    const dw = Math.max(1, Math.round(iw * scale));
    const dh = Math.max(1, Math.round(ih * scale));
    const dx = Math.floor((cw - dw) / 2);
    const dy = Math.floor((ch - dh) / 2);

    if (frameRef.current)
      frameRef.current.style.inset = [dy, cw - dx - dw, ch - dy - dh, dx].map((v) => `${v / sz.dpr}px`).join(' ');

    // source crop around the focus, clamped inside the image
    const zoom = md === 'zoom-pixel' ? zoomForLevel(lv) : 1;
    const sw = iw / zoom;
    const shh = ih / zoom;
    const sx = Math.min(iw - sw, Math.max(0, px * iw - sw / 2));
    const sy = Math.min(ih - shh, Math.max(0, py * ih - shh / 2));

    // full detail = the smaller of the crop's and the drawn rect's short edge
    // measured in CSS px so difficulty is the same on every screen density
    const maxBlocks = Math.min(Math.min(sw, shh), Math.min(dw, dh) / sz.dpr);
    const blocks = blocksForLevel(lv, maxBlocks);
    const key = `${cw}x${ch}|${blocks}|${sx.toFixed(1)},${sy.toFixed(1)},${sw.toFixed(1)}|${ready}`;
    if (key === lastKeyRef.current) return;
    lastKeyRef.current = key;

    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cw, ch);

    if (!Number.isFinite(blocks)) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, shh, dx, dy, dw, dh);
      return;
    }

    const short = Math.min(sw, shh);
    const bw = Math.max(1, Math.round((sw / short) * blocks));
    const bh = Math.max(1, Math.round((shh / short) * blocks));
    let small = smallRef.current;
    if (!small) small = smallRef.current = document.createElement('canvas');
    if (small.width !== bw) small.width = bw;
    if (small.height !== bh) small.height = bh;
    const sctx = small.getContext('2d');
    if (!sctx) return;
    // smoothing on while shrinking = each block is roughly the average of its area
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.clearRect(0, 0, bw, bh);
    sctx.drawImage(img, sx, sy, sw, shh, 0, 0, bw, bh);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, bw, bh, dx, dy, dw, dh);
  };
  const drawRef = useLatest(draw);

  // decode once per blob
  useEffect(() => {
    let alive = true;
    let decoded: ImageBitmap | HTMLImageElement | null = null;
    imgRef.current = null;
    lastKeyRef.current = '';
    decodeBlob(blob)
      .then((img) => {
        decoded = img;
        if (!alive) {
          if ('close' in img) img.close();
          return;
        }
        imgRef.current = img;
        setBroken(false);
        setReady((n) => n + 1);
      })
      .catch(() => {
        if (!alive) return;
        setBroken(true);
        setReady((n) => n + 1);
      });
    return () => {
      alive = false;
      if (decoded && 'close' in decoded) decoded.close();
      imgRef.current = null;
    };
  }, [blob]);

  // track box size and devicePixelRatio
  useLayoutEffect(() => {
    const el = boxRef.current!;
    const measure = () =>
      setSize((s) => {
        const w = el.clientWidth;
        const h = el.clientHeight;
        const dpr = window.devicePixelRatio || 1;
        return s.w === w && s.h === h && s.dpr === dpr ? s : { w, h, dpr };
      });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    // dpr changes (window moved to another screen, zoom)
    let mq: MediaQueryList | null = null;
    const onDpr = () => {
      measure();
      watchDpr();
    };
    const watchDpr = () => {
      mq?.removeEventListener('change', onDpr);
      mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      mq.addEventListener('change', onDpr);
    };
    watchDpr();
    return () => {
      ro.disconnect();
      mq?.removeEventListener('change', onDpr);
    };
  }, []);

  useEffect(
    () => () => {
      // free the scratch canvas backing store
      if (smallRef.current) {
        smallRef.current.width = 0;
        smallRef.current.height = 0;
      }
    },
    [],
  );

  // reveal transition: current level -> 1 in REVEAL_MS, then a flash.
  // A layout effect declared before the follow effect, so it claims the canvas before that one draws 1.
  const mounted = useRef(false);
  useLayoutEffect(() => {
    const first = !mounted.current;
    mounted.current = true;
    if (!revealed || first) return;
    if (prefersReducedMotion()) {
      drawRef.current(1);
      return;
    }
    const from = shownRef.current;
    if (from >= 1) return;
    animRef.current = true;
    let raf = 0;
    let t0 = 0;
    const step = (ts: number) => {
      if (!t0) t0 = ts;
      const t = Math.min(1, (ts - t0) / REVEAL_MS);
      const e = 1 - Math.pow(1 - t, 3);
      drawRef.current(from + (1 - from) * e);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        animRef.current = false;
        flashRef.current?.animate([{ opacity: 0.7 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' });
      }
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      if (animRef.current) {
        // interrupted (revealed flipped back, or unmount): settle on what the props now ask for
        animRef.current = false;
        const now = inputs.current;
        drawRef.current(now.revealed ? 1 : now.level());
      }
    };
  }, [revealed]);

  // follow the level (cheap no-op unless something visible changed)
  useGameLoop(() => {
    if (!animRef.current) drawRef.current(level());
  }, !revealed);
  useLayoutEffect(() => {
    if (animRef.current) return;
    draw(revealed ? 1 : level());
    // draw reads the latest inputs through refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, ready, fx, fy, mode, revealed]);

  return (
    <div ref={boxRef} className={className}>
      <canvas ref={canvasRef} role="img" aria-label={alt} className="absolute inset-0 w-full h-full" />
      <div ref={frameRef} className="quiz-photo-frame" aria-hidden>
        <div ref={flashRef} className="absolute inset-0 bg-white opacity-0" />
      </div>
      {broken && (
        <p className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm sm:text-base font-bold text-stone-200 break-keep">
          사진을 열 수 없습니다. 패스로 넘어가 주세요.
        </p>
      )}
    </div>
  );
};
