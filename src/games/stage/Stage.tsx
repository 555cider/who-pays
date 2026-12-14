import React from 'react';
import { CharacterSprite } from '../../components/character/MemberCharacter';
import type { Mood } from '../../data/roster';
import type { Participant } from '../../types';

/**
 * The game's field and the standings beside it. On a wide screen the field takes all the stage the standings leave,
 * as a size container (`100cqw` × `100cqh`); on a phone it sits on top, `phoneHeight` tall, with the standings under
 * it. The field has no card around it: games draw straight on the night market (`StageBackdrop`).
 */
export const StageLayout: React.FC<{
  board?: React.ReactNode;
  /** Field height on a phone (CSS length) */
  phoneHeight?: string;
  children: React.ReactNode;
}> = ({ board, phoneHeight, children }) => (
  <div
    className="stage-layout"
    data-board={board ? '' : undefined}
    style={phoneHeight ? ({ '--field-phone-h': phoneHeight } as React.CSSProperties) : undefined}
  >
    <div className="stage-field">{children}</div>
    {board}
  </div>
);

/** What a player's row says: `pay` rose (pays, or about to), `safe` green, `out` faded, `turn` amber, `idle` plain */
export type StageTone = 'idle' | 'turn' | 'safe' | 'out' | 'pay';

export interface StageRow {
  participant: Participant;
  /** Rank once settled, or a live position; '–' until then */
  rank?: React.ReactNode;
  /** Short state at the right: 「링 안」, 「탈출」, "8.5초" */
  status?: React.ReactNode;
  tone?: StageTone;
  mood?: Mood;
}

/**
 * Standings: one row per player, read from the sofa. The rows share the height, so 12 players still fit; past 12 they
 * take two columns.
 */
export const StageBoard: React.FC<{ rows: StageRow[]; label?: string; note?: React.ReactNode }> = ({
  rows,
  label = '실시간 순위',
  note,
}) => (
  <aside className="stage-board">
    {note && <div className="stage-note">{note}</div>}
    <ol
      aria-label={label}
      className="stage-rows"
      data-many={rows.length > 12 || undefined}
      style={{ '--rows': rows.length > 12 ? Math.ceil(rows.length / 2) : rows.length } as React.CSSProperties}
    >
      {rows.map(({ participant: p, rank, status, tone = 'idle', mood }) => (
        <li key={p.id} className="stage-row" data-tone={tone}>
          <span className="stage-row-rank">{rank ?? '–'}</span>
          <span className="stage-row-face" aria-hidden>
            <CharacterSprite
              character={p.character}
              color={p.color}
              accessory={p.accessory}
              mood={mood ?? (tone === 'pay' ? 'sweat' : tone === 'safe' ? 'happy' : 'normal')}
            />
          </span>
          <span className="stage-row-name">{p.name}</span>
          {status !== undefined && <span className="stage-row-status">{status}</span>}
        </li>
      ))}
    </ol>
  </aside>
);

/**
 * A line called out over the field: who just left, what comes next. One at a time, at the field's top (default) or
 * bottom. A new `id` pops it in again.
 */
export const StageCall: React.FC<{
  id: React.Key;
  tone?: StageTone | 'final';
  at?: 'top' | 'bottom';
  children: React.ReactNode;
}> = ({ id, tone = 'idle', at = 'top', children }) => (
  <div className="stage-call-slot" data-at={at}>
    <div key={id} className="stage-call animate-pop-in" data-tone={tone}>
      {children}
    </div>
  </div>
);

/** The big card of a turning point (결승 소개, 당첨 확정): a headline, who, and one line under it */
export const StageCard: React.FC<{
  tone?: 'final' | 'pay' | 'win';
  at?: 'top' | 'middle' | 'bottom';
  title: React.ReactNode;
  sub?: React.ReactNode;
  children?: React.ReactNode;
}> = ({ tone = 'final', at = 'middle', title, sub, children }) => (
  <div className="stage-card-slot" data-at={at}>
    <div className="stage-card animate-pop-in" data-tone={tone}>
      <p className="stage-card-title">{title}</p>
      {children && <div className="stage-card-body">{children}</div>}
      {sub && <p className="stage-card-sub">{sub}</p>}
    </div>
  </div>
);
