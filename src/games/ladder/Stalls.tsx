import React, { memo } from 'react';
import type { LadderGame } from './engine';
import type { Geometry } from './layout';

/**
 * The row of stalls the rails end in. A rider drops behind the awning and stands at the counter, so each stall is
 * drawn in two parts: `StallBacks` under the riders, `StallFronts` over them.
 */

interface Props {
  game: LadderGame;
  g: Geometry;
}

const STRIPES = 6;
/** Counters run this far under the field, off the screen */
const FOOT = 90;
/** Awning and cloth: the bet stall is the only red one */
const PLAIN = { a: '#2B7C86', b: '#D9D3C0', board: '#123640', wood: '#4A2F22', light: '#E8B765' };
const BET = { a: '#E11D48', b: '#FFE4D6', board: '#8F0F2E', wood: '#6B1D1D', light: '#FF8A5C' };

const StallBacksView: React.FC<Props> = ({ game, g }) => (
  <svg width={g.width} height={g.height} className="absolute inset-0 overflow-visible" aria-hidden>
    <defs>
      {[PLAIN, BET].map((c, i) => (
        <radialGradient key={i} id={`ladder-in${i}`} cx="0.5" cy="0.3" r="0.8">
          <stop offset="0" stopColor={c.light} />
          <stop offset="1" stopColor={c.wood} />
        </radialGradient>
      ))}
    </defs>
    {game.cards.map((_, c) => {
      const { w, top, awning, open } = g.stall;
      const bet = game.betSlots.includes(c);
      const x = g.xOf(c) - w / 2;
      return (
        <g key={c}>
          <rect
            x={x + w * 0.05}
            y={top + awning * 0.4}
            width={w * 0.9}
            height={open + awning * 0.7}
            fill={`url(#ladder-in${bet ? 1 : 0})`}
          />
          <rect
            x={x + w * 0.05}
            y={top + awning * 0.4}
            width={w * 0.9}
            height={awning * 0.75}
            fill="#000"
            opacity={0.25}
          />
          {[0.05, 0.9].map((k) => (
            <rect key={k} x={x + w * k} y={top + awning * 0.4} width={w * 0.05} height={open + awning} fill="#1A0F14" />
          ))}
        </g>
      );
    })}
  </svg>
);
export const StallBacks = memo(StallBacksView);

const StallFrontsView: React.FC<Props> = ({ game, g }) => (
  <svg width={g.width} height={g.height} className="absolute inset-0 overflow-visible" aria-hidden>
    <defs>
      <radialGradient id="ladder-red">
        <stop offset="0" stopColor="#FF3B4E" stopOpacity="0.75" />
        <stop offset="1" stopColor="#FF3B4E" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="ladder-front" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.6" />
      </linearGradient>
      <linearGradient id="ladder-lamp" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#B3122F" />
        <stop offset="0.45" stopColor="#FF6B5E" />
        <stop offset="1" stopColor="#B3122F" />
      </linearGradient>
      <linearGradient id="ladder-fold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFF" stopOpacity="0.22" />
        <stop offset="0.5" stopColor="#FFF" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.25" />
      </linearGradient>
    </defs>
    {game.cards.map((_, c) => {
      const { w, top, awning, open, counter } = g.stall;
      const bet = game.betSlots.includes(c);
      const cloth = bet ? BET : PLAIN;
      const x = g.xOf(c) - w / 2;
      const counterY = top + awning + open;
      // the awning widens from its top edge to its hem
      const topAt = (i: number) => x + w * 0.07 + (i * w * 0.86) / STRIPES;
      const hemAt = (i: number) => x - w * 0.02 + (i * w * 1.04) / STRIPES;
      const fold = (w * 1.04) / STRIPES;
      const hem = top + awning;
      const lamp = Math.min(w * 0.15, g.char * 0.17);
      return (
        <g key={c}>
          {/* counter: the rider's name lands on it; its foot runs off the bottom of the screen */}
          <rect x={x} y={counterY} width={w} height={counter + FOOT} fill={cloth.board} />
          <rect x={x} y={counterY} width={w} height={counter + FOOT} fill="url(#ladder-front)" />
          <rect x={x} y={counterY} width={w} height={Math.max(3, counter * 0.1)} rx={1.5} fill={cloth.light} />
          {Array.from({ length: STRIPES }, (_, i) => (
            <path
              key={i}
              d={`M${topAt(i)} ${top} H${topAt(i + 1)} L${hemAt(i + 1)} ${hem} a${fold / 2} ${fold * 0.42} 0 0 1 ${-fold} 0 Z`}
              fill={i % 2 ? cloth.b : cloth.a}
            />
          ))}
          <path
            d={`M${topAt(0)} ${top} H${topAt(STRIPES)} L${hemAt(STRIPES)} ${hem} H${hemAt(0)} Z`}
            fill="url(#ladder-fold)"
          />
          {bet &&
            [0.06, 0.94].map((k) => (
              <g key={k} transform={`translate(${x + w * k} ${hem + lamp * 0.35})`}>
                <circle cy={lamp} r={lamp * 2.6} fill="url(#ladder-red)" />
                <path d={`M0 ${-lamp * 0.5} V${lamp * 2.7}`} stroke="#FFD27A" strokeWidth={Math.max(1, lamp * 0.12)} />
                <ellipse cy={lamp} rx={lamp} ry={lamp * 1.05} fill="url(#ladder-lamp)" />
                <ellipse cy={lamp} rx={lamp * 0.5} ry={lamp * 1.05} fill="#FFB199" opacity={0.5} />
                <rect x={-lamp * 0.5} y={-lamp * 0.2} width={lamp} height={lamp * 0.25} rx={1} fill="#FFD27A" />
                <rect x={-lamp * 0.5} y={lamp * 1.95} width={lamp} height={lamp * 0.25} rx={1} fill="#FFD27A" />
              </g>
            ))}
        </g>
      );
    })}
  </svg>
);
export const StallFronts = memo(StallFrontsView);
