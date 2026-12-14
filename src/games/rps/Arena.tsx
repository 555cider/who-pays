import React from 'react';
import { Swords, Target } from 'lucide-react';
import { CharacterSprite } from '../../components/character/MemberCharacter';
import { Mood, colorOf } from '../../data/roster';
import { Hand, MARK_KO, RpsGame, RpsPlayer, groupLabel } from './engine';
import { Burst, Glove, GloveDefs } from './Glove';
import { Duel, GLOVE_RATIO, Role, Spot, layoutField } from './layout';
import './rps.css';

const HAND_KO: Record<Hand, string> = { rock: '바위', scissors: '가위', paper: '보' };

/** Most of the field moves without a new face: skip those sprites */
const Sprite = React.memo(CharacterSprite);

interface ArenaProps {
  game: RpsGame;
  /** Bumps whenever the engine moved: the game itself is one mutable object */
  tick: number;
  w: number;
  h: number;
  /** The stage's pixel (`--su`) */
  su: number;
  wide: boolean;
  /** The bet is settled */
  locked: boolean;
  /** The bet in words: 3등, 꼴등, 1·2등, 꼴등 2명 */
  targetWord: string;
  /** The rank the 결정전 hands to the finalist who pays */
  stakeWord: string;
}

/** A pair's light: a lamp over it and the pool it throws on the ground */
const Light: React.FC<{ d: Duel; hot: boolean; dim: boolean; strong: boolean }> = ({ d, hot, dim, strong }) => {
  const rx = d.u * 0.49;
  const ry = d.u * (d.tall ? 0.15 : 0.1);
  const y = d.feet - ry * 0.25;
  const paint = hot ? 'hot' : 'cool';
  return (
    <g style={{ opacity: dim ? 0.45 : 1, transition: 'opacity 0.3s' }}>
      <path
        d={`M${d.cx - rx * 0.16} -140 H${d.cx + rx * 0.16} L${d.cx + rx} ${y} A${rx} ${ry} 0 0 1 ${d.cx - rx} ${y} Z`}
        fill={`url(#rps-beam-${paint})`}
        opacity={strong ? 1 : 0.45}
      />
      <ellipse cx={d.cx} cy={y} rx={rx} ry={ry} fill={`url(#rps-pool-${paint})`} />
    </g>
  );
};

const LightDefs: React.FC = () => (
  <defs>
    {(
      [
        ['cool', '#DCE7FF', '#8FB0FF'],
        ['hot', '#FFE9A8', '#FFB347'],
      ] as const
    ).map(([k, a, b]) => (
      <React.Fragment key={k}>
        <radialGradient id={`rps-pool-${k}`}>
          <stop offset="0" stopColor={a} stopOpacity="0.95" />
          <stop offset="0.7" stopColor={b} stopOpacity="0.62" />
          <stop offset="0.96" stopColor={b} stopOpacity="0.5" />
          <stop offset="1" stopColor={b} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`rps-beam-${k}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={a} stopOpacity="0.5" />
          <stop offset="1" stopColor={b} stopOpacity="0.08" />
        </linearGradient>
      </React.Fragment>
    ))}
  </defs>
);

/**
 * The field: everybody on it keeps one element for the whole game and glides between its spots, so winners and losers
 * are seen walking to their next opponent, and settled ones to the back row.
 */
const ArenaView: React.FC<ArenaProps> = ({ game, w, h, su, wide, locked, targetWord, stakeWord }) => {
  const { duels, spots } = layoutField(game, w, h, su, wide);
  const z = (y: number) => 10 + Math.round((y / h) * 1000) * 2;
  const revealed = game.phase === 'hold' || game.phase === 'done';
  const chanting = game.phase === 'chant' || game.phase === 'pair';
  const open = new Set(game.throwing);
  const n = game.players.length;
  const pays = (pl: RpsPlayer) => game.inBand(pl.rank);

  const moodOf = (pl: RpsPlayer, role: Role): Mood => {
    if (pl.rank !== undefined && pays(pl)) return role === 'duel' && !game.isFinished ? 'shock' : 'sweat';
    if (role === 'done' || role === 'bye') return pl.mark === 'byeLose' ? 'normal' : 'happy';
    if (role === 'held') return 'sweat';
    if (pl.mark === 'win') return 'happy';
    if (pl.mark === 'lose') return 'dizzy';
    if (pl.mark === 'draw') return 'shock';
    return game.finale ? 'sweat' : 'normal';
  };

  /** Winner steps in, loser is knocked back onto its seat, a tie pushes both back (units: 80 = the body's height) */
  const poseOf = (pl: RpsPlayer, s: Spot) => {
    if (s.role !== 'duel') return undefined;
    const f = s.face;
    const k = game.finale ? 1.3 : 1;
    if (pl.mark === 'win') return `translate(${f * 11 * k}px, 0) scale(${1 + 0.09 * k})`;
    if (pl.mark === 'lose') return `translate(${-f * 7 * k}px, 2px) rotate(${-f * 19}deg) scale(1.06, 0.78)`;
    if (pl.mark === 'draw') return `translate(${-f * 5}px, 0) rotate(${-f * 8}deg)`;
    return undefined;
  };

  const actor = (pl: RpsPlayer) => {
    const p = pl.participant;
    const s = spots.get(p.id);
    if (!s) return null;
    const { role } = s;
    const duel = role === 'duel';
    const paid = pl.rank !== undefined && pays(pl);
    const big = duel && s.size > (wide ? 190 * su : 130);
    const k = s.size / 80;
    /** Too many in the back row for names: the rank alone */
    const tight = role !== 'duel' && s.nameW < 40 * su;
    const nameSize = big ? 'text-xl' : duel && s.size > 110 * su ? 'text-base' : 'text-xs';
    // a long name of a duelist grows towards the hands, not into the next pair
    const nameEm =
      (wide ? { 'text-xl': 27, 'text-base': 20, 'text-xs': 16 } : { 'text-xl': 20, 'text-base': 16, 'text-xs': 12 })[
        nameSize
      ] * su;
    const nameW = duel ? Math.min(s.nameW * 1.5, Math.max(s.nameW, (p.name.length + 1) * nameEm)) : s.nameW;
    const tag =
      pl.rank !== undefined && role !== 'line'
        ? { text: tight ? `${pl.rank}` : `${pl.rank}등`, tone: paid ? 'pay' : pl.rank === 1 ? 'first' : 'rank' }
        : role === 'bye' && pl.mark
          ? { text: MARK_KO[pl.mark], tone: pl.mark }
          : role === 'held'
            ? { text: '대기', tone: 'held' }
            : null;
    return (
      <div key={p.id} className="rps-actor" style={{ transform: `translate(${s.x}px, ${s.y}px)`, zIndex: z(s.y) }}>
        <div className="rps-size" style={{ transform: `scale(${k})` }}>
          <div
            className="absolute rounded-[50%]"
            style={{
              left: -30,
              top: -9,
              width: 60,
              height: 17,
              background: paid ? '#E11D48' : colorOf(p).solid,
              border: '2px solid rgba(255, 255, 255, 0.6)',
            }}
          />
          <div className="rps-pose" style={{ transform: poseOf(pl, s) }}>
            <div
              className="rps-body"
              data-body={role}
              data-ready={duel && !pl.mark ? '' : undefined}
              data-won={duel && pl.mark === 'win' ? '' : undefined}
            >
              <div className="w-full h-full" style={{ transform: s.face < 0 ? 'scaleX(-1)' : undefined }}>
                <Sprite character={p.character} color={p.color} accessory={p.accessory} mood={moodOf(pl, role)} />
              </div>
            </div>
          </div>
        </div>
        {tag && (
          <span
            key={tag.text}
            className={`rps-tag animate-pop-in ${big ? 'text-2xl' : 'text-xs'}`}
            data-tone={tag.tone}
            style={
              duel
                ? {
                    bottom: s.size * 0.7,
                    [s.face > 0 ? 'right' : 'left']: s.size * 0.26,
                    left: s.face > 0 ? 'auto' : undefined,
                  }
                : { bottom: s.size * 0.98, translate: '-50% 0' }
            }
          >
            {tag.text}
          </span>
        )}
        {!tight && (
          <span
            className={`rps-name ${nameSize}`}
            data-tone={paid ? 'pay' : duel && (pl.mark === 'win' || pl.mark === 'lose') ? pl.mark : undefined}
            style={{ maxWidth: nameW, left: (s.face * (nameW - s.nameW)) / 2 }}
          >
            {p.name}
          </span>
        )}
      </div>
    );
  };

  const stakeOf = (d: Duel, draw: boolean): { text: string; tone?: 'pay' | 'draw'; icon?: typeof Target } | null => {
    const { group: g } = d;
    if (game.finale) {
      if (locked) return null;
      return {
        text: `${game.payingSide(g) === 'winner' ? '이긴' : '진'} 사람이 ${stakeWord} 당첨`,
        tone: 'pay',
        icon: Target,
      };
    }
    if (draw) return { text: '비김!', tone: 'draw' };
    // everybody in one group: the ranks say nothing yet
    if (g.lo === 1 && g.hi === n) return null;
    const range = `${g.lo}~${g.hi}위`;
    const roomy = d.u > (wide ? 400 * su : 340);
    const bet = g.lo < game.target + game.count && game.target <= g.hi;
    if (game.inBand(g.lo) && game.inBand(g.hi))
      return { text: roomy ? `${range} · 모두 당첨` : range, tone: 'pay', icon: Target };
    if (bet)
      return {
        text: roomy && (targetWord.length < 4 || d.u > 520 * su) ? `${range} · ${targetWord} 당첨` : range,
        tone: 'pay',
        icon: Target,
      };
    return { text: roomy ? groupLabel(g) : range, icon: roomy ? Swords : undefined };
  };

  const duelView = (d: Duel) => {
    const { pair } = d;
    const A = game.player(pair.a)!;
    const B = game.player(pair.b)!;
    const throwing = open.has(pair);
    const draw = A.mark === 'draw';
    const intro = game.phase === 'intro';
    const fresh = revealed && (throwing || game.finale);
    const hh = d.hand * GLOVE_RATIO;
    const hand = (pl: RpsPlayer, face: 1 | -1) => {
      const won = pl.mark === 'win';
      const lost = pl.mark === 'lose';
      const c = colorOf(pl.participant);
      const x = d.cx - face * d.handX;
      const pose = won
        ? `translateX(${face * 16}%) scale(1.2)`
        : lost
          ? `translate(${-face * 16}%, 16%) rotate(${-face * 24}deg) scale(0.8)`
          : draw
            ? `translateX(${face * 5}%)`
            : undefined;
      return (
        <div
          key={pl.participant.id}
          className="rps-hand"
          style={{
            left: x - d.hand / 2,
            top: d.handY - hh / 2,
            width: d.hand,
            height: hh,
            transform: pose,
            opacity: lost ? 0.7 : 1,
            zIndex: won ? 2 : 1,
          }}
          role="img"
          aria-label={`${pl.participant.name} ${pl.hand ? HAND_KO[pl.hand] : '준비'}`}
        >
          <div className="w-full h-full" style={{ transform: face < 0 ? 'scaleX(-1)' : undefined }}>
            <div
              className="rps-arm"
              data-pump={throwing && chanting ? '' : undefined}
              data-fresh={fresh ? '' : undefined}
            >
              <Glove hand={pl.hand ?? 'rock'} color={c.solid} soft={c.soft} sleeve={!d.tall} />
            </div>
          </div>
        </div>
      );
    };
    const wonFace = pair.winner ? (pair.winner === pair.a ? 1 : -1) : 0;
    const burst = draw ? d.hand * 1.9 : d.hand * 1.75;
    const stake = stakeOf(d, draw);
    const Icon = stake?.icon;
    return (
      <React.Fragment key={`${game.finale ? 'f' : game.round}-${pair.a}`}>
        <div className="rps-duel" style={{ zIndex: z(d.feet) - 1 }}>
          {intro ? (
            <div
              className="rps-vs"
              style={{ left: d.cx, top: d.handY, fontSize: d.u * (d.tall ? 0.24 : 0.16) }}
              aria-hidden
            >
              <div className="animate-pop-in">VS</div>
            </div>
          ) : (
            <div className="rps-duel-hands" style={{ transformOrigin: `${d.cx}px ${d.handY}px` }}>
              {revealed && (draw || wonFace !== 0) && (
                <div
                  key={pair.throws}
                  className="rps-burst"
                  style={{
                    left: d.cx + (draw ? 0 : -wonFace * d.handX * 0.7),
                    top: d.handY,
                    width: burst,
                    height: burst,
                  }}
                >
                  <div className="w-full h-full animate-pop-in">
                    <Burst kind={draw ? 'draw' : 'win'} />
                  </div>
                </div>
              )}
              {hand(A, 1)}
              {hand(B, -1)}
            </div>
          )}
        </div>
        {stake && (
          <div
            key={stake.text}
            className={`rps-stake ${game.finale ? 'text-xl' : d.u > 480 * su ? 'text-lg' : 'text-xs'}`}
            data-tone={stake.tone}
            style={{ left: d.cx, top: d.labelY, zIndex: z(d.feet) + 1 }}
          >
            {Icon && <Icon aria-hidden />}
            {stake.text}
          </div>
        )}
      </React.Fragment>
    );
  };

  const tg = game.targetGroup;
  return (
    <>
      <GloveDefs />
      <svg width={w} height={h} className="absolute inset-0 overflow-visible pointer-events-none" aria-hidden>
        <LightDefs />
        {duels.map((d) => (
          <Light
            key={d.pair.a}
            d={d}
            hot={game.finale || d.group === tg}
            dim={!game.finale && !!d.pair.winner}
            strong={duels.length < 3}
          />
        ))}
      </svg>
      {duels.map(duelView)}
      {game.players.map(actor)}
    </>
  );
};

/** Redrawn only when the engine moved (`tick`) or the field changed, not with the HUD's clock */
export const Arena = React.memo(ArenaView);
