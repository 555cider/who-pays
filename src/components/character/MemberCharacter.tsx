import React, { useId } from 'react';
import { Participant } from '../../types';
import { AccessoryId, CharacterId, MemberColor, Mood, characterOf, colorOf } from '../../data/roster';
import { CAST } from './cast';
import { Accessory, BLUSH, Crown, Ctx, Eye, Gear, HAT_HEIGHT, HAT_LIKE, MoodFx, Mouth, Snack, limbs } from './kit';

/* ---------- composition ---------- */

const Sprite: React.FC<{
  sn: Snack;
  gear: Gear;
  running: boolean;
  mood: Mood;
  accessory: AccessoryId;
  crown: boolean;
}> = ({ sn, gear, running, mood, accessory, crown }) => {
  const uid = `c${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const c: Ctx = { gear, running, mood, uid, hat: HAT_LIKE.has(accessory) };
  const { a, persona } = sn;
  const k = a.eyeScale ?? 1;
  const showBlush = mood === 'happy' || (mood === 'normal' && persona.blush);
  const top = a.headTop.y - (HAT_HEIGHT[accessory] ?? 0);
  const lim = limbs(c, sn);
  const inFront =
    accessory === 'bowtie' || accessory === 'glasses' || accessory === 'sunglasses' || HAT_LIKE.has(accessory);
  return (
    // The canvas reaches 34 units above the 100×100 box (positioned to match), so crowns and tall hats stay
    // inside the SVG: html2canvas rasterizes the SVG alone and ignores overflow-visible
    <svg
      viewBox="0 -34 100 134"
      className="absolute left-0 w-full drop-shadow-sm overflow-visible"
      style={{ top: '-34%', height: '134%' }}
    >
      {sn.back?.(c)}
      {lim.behind}
      {sn.body(c)}
      {mood === 'sweat' && (
        // The payer turns pale from the top down, with gloom lines on the forehead
        <>
          <defs>
            <clipPath id={`${uid}s`}>
              <path d={sn.silhouette} />
            </clipPath>
            <linearGradient id={`${uid}p`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#5B6CFF" stopOpacity="0.55" />
              <stop offset="0.55" stopColor="#5B6CFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <g clipPath={`url(#${uid}s)`}>
            <rect x="0" y="0" width="100" height="100" fill={`url(#${uid}p)`} />
            {[-7, 0, 7].map((dx) => (
              <line
                key={dx}
                x1={a.headTop.x + dx}
                y1={a.headTop.y + 3}
                x2={a.headTop.x + dx}
                y2={a.headTop.y + 11}
                stroke="#3B3F8F"
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity="0.7"
              />
            ))}
          </g>
        </>
      )}
      {showBlush &&
        a.blush.map((b, i) => (
          <ellipse key={i} cx={b.x} cy={b.y} rx={3.8 * k} ry={2.3 * k} fill={BLUSH} opacity={0.6} />
        ))}
      <Eye p={a.eyes[0]} side={0} style={persona.eyes} mood={mood} k={k} iris={persona.iris} />
      <Eye p={a.eyes[1]} side={1} style={persona.eyes} mood={mood} k={k} iris={persona.iris} />
      <Mouth p={a.mouth} kind={persona.mouth} mood={mood} k={k} />
      {sn.front?.(c)}
      {inFront && <Accessory id={accessory} a={a} gear={gear} />}
      {lim.front}
      {(accessory === 'ribbon' || accessory === 'flower') && <Accessory id={accessory} a={a} gear={gear} />}
      <MoodFx a={a} mood={mood} top={top} />
      {crown && <Crown a={a} accessory={accessory} />}
    </svg>
  );
};

interface CharacterSpriteProps {
  character: CharacterId;
  color: MemberColor;
  accessory?: AccessoryId;
  mood?: Mood;
  isRunning?: boolean;
  /** Draws the winner's crown above the head (and above any hat). */
  crown?: boolean;
  /** Box the sprite fills; defaults to its parent's size. */
  className?: string;
}

/**
 * Snack sprite tinted by a member color, for previews and pickers where there is no participant yet. Memoized: a game
 * re-renders ten times a second for its clock, and the SVG is the dear part.
 */
export const CharacterSprite: React.FC<CharacterSpriteProps> = React.memo(
  ({
    character,
    color,
    accessory = 'none',
    mood = 'normal',
    isRunning = false,
    crown = false,
    className = 'w-full h-full',
  }) => {
    const sn = CAST[character] as Snack | undefined;
    const { solid, soft, ink } = colorOf({ color });
    return (
      <div className={`relative ${className}`}>
        {sn ? (
          <Sprite
            sn={sn}
            gear={{ solid, soft, ink }}
            running={isRunning}
            mood={mood}
            accessory={accessory}
            crown={crown}
          />
        ) : (
          <svg viewBox="0 0 100 100" className="w-full h-full overflow-visible">
            <text x="50" y="54" textAnchor="middle" dominantBaseline="middle" fontSize="72">
              {characterOf({ character }).emoji}
            </text>
          </svg>
        )}
      </div>
    );
  },
);

interface MemberCharacterProps {
  participant: Participant;
  isRunning?: boolean;
  isLeader?: boolean;
  isWinner?: boolean;
  size?: 'sm' | 'md' | 'lg';
  showDust?: boolean;
  /** Set false where the screen shows the catchphrase itself (the bubble grows sideways and can overflow). */
  showCatchphrase?: boolean;
  /** Face to make; screens that don't care leave it `normal`. */
  mood?: Mood;
}

const SIZE_CLASS = {
  sm: 'w-10 h-10',
  md: 'w-14 h-14',
  lg: 'w-20 h-20',
} as const;

const MemberCharacterView: React.FC<MemberCharacterProps> = ({
  participant,
  isRunning = false,
  isLeader = false,
  isWinner = false,
  size = 'md',
  showDust = true,
  showCatchphrase = true,
  mood = 'normal',
}) => {
  const { catchphrase } = participant;
  const tone = colorOf(participant);

  return (
    <div className={`relative flex items-center justify-center select-none ${SIZE_CLASS[size]}`}>
      {/* Dust clouds behind the runner */}
      {isRunning && showDust && (
        <div className="absolute -left-3 bottom-1 pointer-events-none z-0">
          <div className="w-2.5 h-2.5 rounded-full bg-amber-200/80 animate-dust-1" />
          <div className="w-2 h-2 rounded-full bg-amber-300/60 animate-dust-2 -mt-1 ml-1" />
        </div>
      )}

      {/* Speed lines when leading */}
      {isRunning && isLeader && (
        <div className="absolute -left-6 top-1/2 -translate-y-1/2 pointer-events-none opacity-60">
          <div className="w-4 h-0.5 bg-amber-400 rounded-full mb-1" />
          <div className="w-6 h-0.5 bg-amber-300 rounded-full" />
        </div>
      )}

      {/* The member's catchphrase when they finish 1st */}
      {isWinner && showCatchphrase && size !== 'sm' && catchphrase && (
        <div className="absolute -top-2 left-full -ml-2 z-30 pointer-events-none animate-bounce">
          <div
            className="relative bg-white border-2 font-black text-xs px-2.5 py-0.5 rounded-full shadow-md whitespace-nowrap flex items-center gap-0.5"
            style={{ borderColor: tone.solid, color: tone.ink }}
          >
            <span>{catchphrase}</span>
            <div
              className="absolute top-1/2 -left-1 -translate-y-1/2 w-2 h-2 bg-white border-l-2 border-b-2 rotate-45"
              style={{ borderColor: tone.solid }}
            />
          </div>
        </div>
      )}

      {/* Body with trot bounce; the crown (winner or current leader) rides on the head inside the sprite */}
      <div className={`w-full h-full relative z-10 ${isRunning ? 'animate-run-bounce' : ''}`}>
        <CharacterSprite
          character={participant.character}
          color={participant.color}
          accessory={participant.accessory}
          mood={mood}
          isRunning={isRunning}
          crown={isWinner || (isRunning && isLeader)}
        />
      </div>
    </div>
  );
};

// Games re-render every animation frame; props are primitives plus a stable participant, so skip unchanged sprites
export const MemberCharacter = React.memo(MemberCharacterView);
