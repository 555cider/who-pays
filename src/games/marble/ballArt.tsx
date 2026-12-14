import React, { memo, useEffect, useRef } from 'react';
import { CharacterSprite } from '../../components/character/MemberCharacter';
import { CAST } from '../../components/character/cast';
import { colorOf, emojiOf, type Mood } from '../../data/roster';
import type { Participant } from '../../types';

/**
 * The marbles as pictures for the canvas: a glass ball in the member's color with the snack's face inside, one per
 * mood. The character components are drawn off screen once, turned into images and dropped again.
 */

const MOODS: Mood[] = ['normal', 'happy', 'shock', 'sweat', 'dizzy'];

/** Pictures by `<participant id>/<mood>`; the ball takes up `BALL_FILL` of its picture */
export type BallArt = Map<string, HTMLCanvasElement>;
export const artKey = (id: string, mood: Mood) => `${id}/${mood}`;
/** The ball's diameter as a share of its picture */
export const BALL_FILL = 0.94;
/** Sprite units (of 100) across the ball: the face and the top of the snack, not its feet */
const FACE_SPAN = 66;

const pictureSize = (n: number) => (n <= 12 ? 192 : 112);

function paintBall(p: Participant, n: number, face?: HTMLImageElement): HTMLCanvasElement {
  const size = pictureSize(n);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const { soft, solid } = colorOf(p);
  const m = size / 2;
  const r = (size * BALL_FILL) / 2;
  const glass = ctx.createRadialGradient(m, m * 0.8, r * 0.1, m, m, r);
  glass.addColorStop(0, '#FFFFFF');
  glass.addColorStop(0.55, soft);
  glass.addColorStop(1, solid);
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.arc(m, m, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (face) {
    const a = CAST[p.character]?.a;
    const fx = a ? (a.eyes[0].x + a.eyes[1].x) / 2 : 50;
    const fy = a ? (a.eyes[0].y + a.eyes[1].y) / 4 + a.mouth.y / 2 - 3 : 50;
    const u = (r * 2) / FACE_SPAN;
    // the sprite's picture is 100 wide and 134 tall, its box starting 34 down
    ctx.drawImage(face, m - fx * u, m - (fy + 34) * u, 100 * u, 134 * u);
  } else {
    ctx.font = `${r * 1.15}px "Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emojiOf(p), m, m + r * 0.08);
  }
  // the glass darkens toward its edge
  const edge = ctx.createRadialGradient(m, m, r * 0.72, m, m, r);
  edge.addColorStop(0, 'rgba(20, 8, 50, 0)');
  edge.addColorStop(1, 'rgba(20, 8, 50, 0.42)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
  ctx.lineWidth = r * 0.1;
  ctx.strokeStyle = solid;
  ctx.beginPath();
  ctx.arc(m, m, r * 0.95, 0, Math.PI * 2);
  ctx.stroke();
  return c;
}

/** Balls with the emoji inside, ready at once; the faces replace them as they load */
export function emojiArt(participants: readonly Participant[]): BallArt {
  return new Map(participants.map((p) => [artKey(p.id, 'normal'), paintBall(p, participants.length)]));
}

/** Off-screen characters for `art`; `onDone` fires once every picture is in, then this can go */
export const BallArtSource: React.FC<{
  participants: Participant[];
  art: BallArt;
  onDone: () => void;
}> = memo(({ participants, art, onDone }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let off = false;
    const load = async () => {
      const px = pictureSize(participants.length) * 1.5;
      for (const box of ref.current?.querySelectorAll<HTMLElement>('[data-ball]') ?? []) {
        const p = participants[Number(box.dataset.ball)];
        const svg = box.querySelector('svg')?.cloneNode(true) as SVGSVGElement | undefined;
        if (!svg) continue;
        svg.setAttribute('width', String(px));
        svg.setAttribute('height', String(px * 1.34));
        svg.removeAttribute('style');
        const img = new Image();
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
        try {
          await img.decode();
          if (off) return;
          art.set(artKey(p.id, box.dataset.mood as Mood), paintBall(p, participants.length, img));
        } catch {
          // the emoji ball stays
        }
      }
      if (!off) onDone();
    };
    void load();
    return () => {
      off = true;
    };
  }, [participants, art, onDone]);
  return (
    <div ref={ref} className="absolute w-0 h-0 overflow-hidden invisible" aria-hidden>
      {MOODS.map((mood) =>
        participants.map((p, i) => (
          <div key={artKey(p.id, mood)} data-ball={i} data-mood={mood} className="w-10 h-10">
            <CharacterSprite character={p.character} color={p.color} accessory={p.accessory} mood={mood} />
          </div>
        )),
      )}
    </div>
  );
});
