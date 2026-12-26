import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bot, ChevronRight, Crown, LogOut, Undo2, Zap } from 'lucide-react';
import { CharacterSprite } from '../../components/character/MemberCharacter';
import { RulesButton } from '../../components/RulesButton';
import { SoundButton } from '../../components/SoundButton';
import { MEMBER_COLORS, type Mood } from '../../data/roster';
import { StageBackdrop } from '../../games/stage/StageBackdrop';
import { STAGE_THEMES } from '../../games/stage/themes';
import type { Participant } from '../../types';
import { isTv } from '../../utils/tv';
import type { Team } from '../types';
import { focusForKeys, focusKeyHomeSoon, useBoardKeys } from './keyNav';

/**
 * The frame's content width as `--frame-w` on the page root while a game is on screen, so the app header above lines
 * up with the game (the frame's width follows the board's shape and the screen).
 */
function useFrameWidth(ref: React.RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement.style;
    const ro = new ResizeObserver(() => root.setProperty('--frame-w', `${el.getBoundingClientRect().width}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.removeProperty('--frame-w');
    };
  }, [ref]);
}

/**
 * Common frame of every board game: a neutral top bar, the board on the left and a side panel (turn card, controls,
 * team list) on the right; on phones the panel stacks under the board. Colors stay neutral here; team colors belong
 * to pieces, team marks, the turn card and the ring around the board.
 *
 * Size: the frame fills the screen under the app header (no page scroll from lg up) and grows with it; see
 * `.board-frame` in index.css. The board is fitted into its slot by `boardAspect` / `boardExtra` (`.board-fit`).
 *
 * TV: the night market of the bet games lies behind, the board takes the whole height and the top bar becomes the first
 * row of the side panel (`html.tv .board-frame` in index.css).
 */
export const BoardFrame: React.FC<{
  game: { name: string; emoji: string };
  /** Short facts after the game name: move count, timer */
  status?: React.ReactNode;
  /** Buttons before 경기 중단 (UndoButton) */
  actions?: React.ReactNode;
  onCancel: () => void;
  /** The game is over: 경기 중단 hides (its place stays) */
  finished?: boolean;
  /** The turn card: above the board on phones (players look there first), top of the side panel on wide screens */
  turn?: React.ReactNode;
  /** A moment shown over the turn card instead of over the board (CrisisBanner); renders nothing when idle */
  alert?: React.ReactNode;
  board: React.ReactNode;
  /** Width / height of `board`, for fitting it into the screen */
  boardAspect?: number;
  /** Fixed-height rows inside `board` beside the aspect part (a caption line), as a CSS length */
  boardExtra?: string;
  /** Phones: the most height the board (with its rows) may take, so controls under it stay in view; default the screen */
  boardPhoneHeight?: string;
  /** TV: size of the side panel's text and controls; less for a panel with more in it, which has to fit the height */
  tvScale?: number;
  /** Team to move: rings the board's `board-surface` in its color; null = no ring (game over) */
  turnTeam?: Team | null;
  panel: React.ReactNode;
}> = ({
  game,
  status,
  actions,
  onCancel,
  finished = false,
  turn,
  alert,
  board,
  boardAspect = 1,
  boardExtra,
  boardPhoneHeight,
  tvScale = 1.16,
  turnTeam,
  panel,
}) => {
  const innerRef = useRef<HTMLDivElement>(null);
  useFrameWidth(innerRef);
  useBoardKeys();
  const vars = {
    '--board-ar': boardAspect,
    '--board-extra': boardExtra ?? '0px',
    '--board-phone-h': boardPhoneHeight,
    '--tv-scale': tvScale,
    '--turn-color': turnTeam ? MEMBER_COLORS[turnTeam.color].solid : 'transparent',
  } as React.CSSProperties;
  // TV: ↑ off the board's top edge goes to the top bar, which lies beside the board there, not above it
  const topActions = useRef<HTMLDivElement>(null);
  const toTopBar = (e: React.KeyboardEvent) => {
    if (!isTv || e.key !== 'ArrowUp' || e.defaultPrevented) return;
    e.preventDefault();
    topActions.current?.querySelector('button')?.focus();
  };
  return (
    <div
      className="board-frame min-h-[calc(100dvh-var(--frame-top))] lg:h-[calc(100dvh-var(--frame-top))] bg-slate-50 py-3 px-2 sm:px-6 select-none overflow-x-hidden lg:overflow-hidden"
      style={vars}
      // A pointer press leaves no focus behind: Space must not press 경기 중단, 무르기 or a result chip again
      // (윷놀이 throws on Space). Keyboard presses (detail 0) keep their focus.
      onClick={(e) => {
        if (e.detail > 0) (e.target as Element).closest('button')?.blur();
      }}
    >
      {isTv && (
        <div className="board-stage">
          <StageBackdrop theme={STAGE_THEMES.yut} mood="calm" />
        </div>
      )}
      <div ref={innerRef} className="board-frame-inner mx-auto w-full h-full flex flex-col gap-3">
        <div className="board-top h-12 shrink-0 flex items-center justify-between gap-2 bg-white px-3 rounded-2xl border border-slate-200">
          <div className="board-top-info flex items-center gap-3 min-w-0">
            <span
              title={game.name}
              className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 text-slate-800 rounded-lg text-xs font-bold whitespace-nowrap"
            >
              <span aria-hidden>{game.emoji}</span>
              {/* Phones: the emoji only, so the status beside it keeps its room */}
              <span className="sr-only sm:not-sr-only">{game.name}</span>
            </span>
            <div className="board-top-status flex items-center gap-3 text-xs font-semibold text-slate-600 tabular-nums min-w-0 overflow-hidden whitespace-nowrap">
              {status}
            </div>
          </div>
          <div ref={topActions} className="board-top-actions flex items-center gap-1">
            <RulesButton className="h-11 lg:h-9 px-2" />
            <SoundButton className="h-11 lg:h-9 px-2" />
            {actions}
            <CancelButton onCancel={onCancel} hidden={finished} />
          </div>
        </div>
        <div className="board-grid grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_var(--panel-w)] lg:grid-rows-[auto_minmax(0,1fr)] gap-3 items-start lg:flex-1 lg:min-h-0">
          {turn && (
            <div className="board-turn relative lg:col-start-2 lg:row-start-1">
              {turn}
              {alert && <div className="absolute inset-x-0 top-0 h-36 z-20 pointer-events-none">{alert}</div>}
            </div>
          )}
          <div
            className="board-slot relative min-w-0 lg:h-full flex justify-center items-start lg:col-start-1 lg:row-start-1 lg:row-span-2"
            onKeyDown={toTopBar}
          >
            <div className="board-fit relative">{board}</div>
          </div>
          <div className="board-panel flex flex-col gap-3 lg:col-start-2 lg:row-start-2 lg:h-full lg:min-h-0 lg:overflow-y-auto">
            {panel}
          </div>
        </div>
      </div>
    </div>
  );
};

/** 경기 중단 that needs a second press within 3 s; same width in both states so the bar does not move */
const CancelButton: React.FC<{ onCancel: () => void; hidden: boolean }> = ({ onCancel, hidden }) => {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      onClick={() => (armed ? onCancel() : setArmed(true))}
      title={armed ? '한 번 더 누르면 로비로 돌아감' : '이 판을 그만두고 로비로 돌아감'}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      aria-label={armed ? '중단 확인' : '경기 중단'}
      data-armed={armed || undefined}
      className={`w-24 shrink-0 h-11 lg:h-9 text-xs font-semibold px-2 rounded-lg cursor-pointer ${
        armed ? 'bg-rose-600 text-white' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
      } ${hidden ? 'invisible' : ''}`}
    >
      {isTv && <LogOut className="w-3.5 h-3.5" aria-hidden />}
      <span>{armed ? '중단 확인' : '경기 중단'}</span>
    </button>
  );
};

/**
 * 무르기 for the top bar: takes back the last move; keeps its place while it cannot. aria-disabled, not disabled: once
 * pressed with keys it stays shown (greyed) while it holds focus, so focus never drops to the page; a board with a
 * `data-key-home` takes focus back right away, and the button hides as soon as focus leaves it.
 */
export const UndoButton: React.FC<{ onUndo: () => void; can: boolean; title?: string }> = ({
  onUndo,
  can,
  title = '방금 한 수 취소',
}) => {
  const [focused, setFocused] = useState(false);
  const hidden = !can && !focused;
  return (
    <button
      type="button"
      onClick={(e) => {
        if (!can) return;
        onUndo();
        focusKeyHomeSoon(e.currentTarget);
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      aria-disabled={!can}
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      title={title}
      className={`h-11 lg:h-9 shrink-0 whitespace-nowrap flex items-center gap-1 px-2.5 rounded-lg text-xs font-semibold text-slate-700 border border-slate-200 bg-white hover:bg-slate-100 active:translate-y-px cursor-pointer aria-disabled:text-slate-400 aria-disabled:cursor-default aria-disabled:hover:bg-white ${
        hidden ? 'invisible' : ''
      }`}
    >
      <Undo2 className="w-3.5 h-3.5" aria-hidden />
      <span>무르기</span>
    </button>
  );
};

/**
 * The one way from a finished board to the result screen (games keep the final board in view until then). A player on
 * keys gets focus here as soon as it can be pressed.
 */
export const ResultButton: React.FC<{ onClick: () => void; disabled?: boolean }> = ({ onClick, disabled }) => {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!disabled) focusForKeys(ref.current);
  }, [disabled]);
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      disabled={disabled}
      title="최종 순위와 명장면"
      className="h-14 w-full flex items-center justify-center gap-1 rounded-2xl bg-slate-900 text-white text-lg font-black hover:bg-slate-700 disabled:opacity-40 disabled:cursor-default cursor-pointer"
    >
      결과 보기
      <ChevronRight className="w-5 h-5" aria-hidden />
    </button>
  );
};

const Avatar: React.FC<{ team: Team; player?: Participant; mood?: Mood }> = ({ team, player, mood }) => (
  <div
    className="w-18 h-18 shrink-0 rounded-2xl flex items-center justify-center"
    style={{ background: MEMBER_COLORS[team.color].soft }}
  >
    {player ? (
      <CharacterSprite
        character={player.character}
        color={player.color}
        accessory={player.accessory}
        mood={mood}
        className="w-15 h-15"
      />
    ) : (
      <Bot className="w-10 h-10 text-slate-500" aria-hidden />
    )}
  </div>
);

/**
 * Shell of the turn card and the cards that take its place (win, draw): fixed height (`h-36`, also the alert's), so
 * nothing below moves. `foot` is a full-width line under a divider.
 */
const CardShell: React.FC<{ border: string; children: React.ReactNode; foot?: React.ReactNode }> = ({
  border,
  children,
  foot,
}) => (
  <div className="h-36 flex flex-col rounded-2xl bg-white border-2 px-3" style={{ borderColor: border }}>
    <div className="flex-1 min-h-0 flex items-center gap-3">{children}</div>
    {foot && <div className="h-10 shrink-0 flex items-center gap-2 min-w-0 border-t border-slate-200">{foot}</div>}
  </div>
);

/**
 * Who moves now, and who comes next, in the team color. A hand-over shows here alone (the avatar pops in, the border and
 * the board's ring change color): nothing is called out over the board, which would come up on every single move.
 */
export const TurnCard: React.FC<{
  team: Team;
  /** The member making this move; missing = the computer */
  player?: Participant;
  /** Face of the mover: happy after a big move, sweat in danger */
  mood?: Mood;
  /** Word after the name when the turn is out of the ordinary: "한 번 더" */
  verb?: string;
  /** Short mark after the name that must not be cut: 흑·백 */
  badge?: React.ReactNode;
  sub?: React.ReactNode;
  next?: { team: Team; player?: Participant }[];
  /** Right side: a turn timer ring */
  aside?: React.ReactNode;
  /** End of the 다음 line: the 작전 타임 button of the team to move (HuddleButton) */
  action?: React.ReactNode;
  /** Which member of a relay team plays now (1-based); shown before `sub` for teams of two or more */
  relay?: { at: number; size: number };
}> = ({ team, player, mood, verb, badge, sub, next, aside, action, relay }) => {
  const c = MEMBER_COLORS[team.color];
  const foot =
    (next && next.length > 0) || action ? (
      <>
        {next && next.length > 0 && (
          <div className="flex items-center gap-1.5 text-sm text-slate-600 min-w-0 overflow-hidden whitespace-nowrap">
            다음
            {next.map((n, i) => (
              <span key={i} className="flex items-center gap-1 font-bold text-slate-800 shrink-0">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: MEMBER_COLORS[n.team.color].solid }} />
                {n.player?.name ?? '컴퓨터'}
              </span>
            ))}
          </div>
        )}
        {action && <div className="ml-auto shrink-0">{action}</div>}
      </>
    ) : undefined;
  return (
    <CardShell border={c.solid} foot={foot}>
      <div key={player?.id ?? `computer-${team.index}`} className="animate-pop-in shrink-0">
        <Avatar team={team} player={player} mood={mood} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="h-5 flex items-center gap-2 text-sm font-bold whitespace-nowrap">
          <span style={{ color: c.ink }}>{team.name}</span>
          {badge && <span className="flex items-center gap-1 text-slate-700">{badge}</span>}
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-3xl font-black text-slate-900 truncate">{player?.name ?? '컴퓨터'}</span>
          {verb && (
            <span className="text-xl font-black shrink-0" style={{ color: c.ink }}>
              {verb}
            </span>
          )}
        </div>
        <div className="h-6 flex items-center text-sm text-slate-600 whitespace-nowrap overflow-hidden">
          {relay && relay.size > 1 && (
            <span className="mr-2 font-bold text-slate-700 shrink-0">
              릴레이 {relay.at}/{relay.size}
            </span>
          )}
          <span className="truncate">{sub}</span>
        </div>
      </div>
      {aside}
    </CardShell>
  );
};

/**
 * The turn card's place once a team wins: 「빨강팀 승리」 with the member who made the winning move. `title` replaces
 * 승리 for a win on points (「1위」).
 */
export const WinCard: React.FC<{
  team: Team;
  /** Who made the decisive move; missing = the computer */
  player?: Participant;
  verb?: string;
  /** Line under the title: what the decisive move was ("23수째 가로") */
  sub?: React.ReactNode;
  /** Word before the player's name on the last line */
  byLabel?: string;
}> = ({ team, player, verb = '승리', sub, byLabel = '결정타' }) => {
  const c = MEMBER_COLORS[team.color];
  return (
    <CardShell border={c.solid}>
      <Avatar team={team} player={player} mood="happy" />
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="text-3xl font-black truncate" style={{ color: c.ink }}>
            {team.name}
          </span>
          <span className="text-xl font-black text-slate-900 shrink-0">{verb}</span>
        </div>
        <div className="mt-1 flex items-center gap-1 text-base font-bold text-slate-800 min-w-0">
          <Zap className="w-4 h-4 shrink-0 text-slate-500" aria-hidden />
          <span className="shrink-0">{byLabel}</span>
          <span className="truncate">{player?.name ?? '컴퓨터'}</span>
        </div>
        {sub && <div className="h-6 flex items-center text-sm text-slate-600 truncate">{sub}</div>}
      </div>
    </CardShell>
  );
};

/** The turn card's place once a game ends level: both team colors, 무승부, why and how long */
export const DrawCard: React.FC<{ teams: Team[]; reason: string; sub: React.ReactNode }> = ({ teams, reason, sub }) => (
  <CardShell border="#cbd5e1">
    <div className="w-18 h-18 shrink-0 rounded-2xl bg-slate-100 flex items-center justify-center">
      <span className="flex -space-x-2">
        {teams.map((t) => (
          <span
            key={t.index}
            className="w-8 h-8 rounded-full ring-2 ring-slate-100"
            style={{ background: MEMBER_COLORS[t.color].solid }}
          />
        ))}
      </span>
    </div>
    <div className="flex-1 min-w-0">
      <div className="text-sm font-bold text-slate-600">{reason}</div>
      <div className="text-3xl font-black text-slate-900">무승부</div>
      <div className="h-6 text-sm text-slate-600 truncate">{sub}</div>
    </div>
  </CardShell>
);

/** A team row's progress, as numbers the game hands over: 「도착 2/4」, 「흑 3수」 */
export interface TeamProgress {
  /** Word before the count: 도착, 흑 */
  label?: string;
  value: number;
  /** Out of; with 10 or fewer, a segment bar in the team color shows it too */
  total?: number;
  /** After the count: 수, 칸 */
  unit?: string;
  /** Before the label: a stone */
  icon?: React.ReactNode;
  /** Small fact under the count: 남은 34칸, 판 위 1 */
  note?: React.ReactNode;
}

/**
 * Team rows of the side panel: name, members and progress only (whose turn it is, and who is next, is the turn
 * card's); the team to move is outlined. `badge` is a passing moment of a team (잡힘, 도착 직전). Rows get lower as
 * teams are added so four still fit the panel's height: one line each (members after the name, no segment bar).
 */
export const TeamList: React.FC<{
  teams: Team[];
  /** Team to move, outlined; -1 = none */
  current: number;
  /** Winner's row gets a crown */
  winner?: number | null;
  progress: (team: Team) => TeamProgress;
  badge?: (team: Team) => React.ReactNode;
}> = ({ teams, current, winner, progress, badge }) => {
  const dense = teams.length >= 4;
  const rowH = dense ? 'h-11' : teams.length === 3 ? 'h-14' : 'h-16';
  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-2 flex flex-col gap-1">
      {teams.map((t) => {
        const c = MEMBER_COLORS[t.color];
        const p = progress(t);
        const mark = badge?.(t);
        const segments = !dense && p.total !== undefined && p.total <= 10 ? p.total : 0;
        const members = t.members.length ? t.members.map((m) => m.name).join('·') : '컴퓨터';
        const name = (
          <span className="flex items-center gap-1 text-sm font-bold shrink-0" style={{ color: c.ink }}>
            {t.name}
            {winner === t.index && <Crown className="w-4 h-4 shrink-0 text-amber-500" aria-label="승리" />}
          </span>
        );
        return (
          <div
            key={t.index}
            className={`${rowH} flex items-center gap-2 px-2 rounded-xl border-2 ${
              t.index === current ? 'border-slate-900 bg-slate-50' : 'border-transparent'
            }`}
          >
            <span className={`w-1 ${dense ? 'h-6' : 'h-10'} rounded-full shrink-0`} style={{ background: c.solid }} />
            {dense ? (
              <div className="w-40 shrink-0 min-w-0 flex items-baseline gap-1.5">
                {name}
                <span className="text-sm text-slate-600 truncate">{members}</span>
              </div>
            ) : (
              <div className="team-names w-24 shrink-0 min-w-0">
                {name}
                <div className="text-sm text-slate-600 truncate">{members}</div>
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline gap-1 min-w-0 whitespace-nowrap">
                {p.icon && <span className="self-center shrink-0">{p.icon}</span>}
                {p.label && <span className="text-sm font-bold text-slate-700">{p.label}</span>}
                <span className="text-sm font-bold text-slate-600">
                  <span className="text-xl font-black text-slate-900 tabular-nums">{p.value}</span>
                  {p.total !== undefined && `/${p.total}`}
                  {p.unit}
                </span>
                {/* TV: the wider names leave no room for both, and the note can be read off the board */}
                {p.note && !(isTv && mark) && <span className="ml-1 text-sm text-slate-600 truncate">{p.note}</span>}
              </div>
              {segments > 0 && (
                <div className="mt-1 flex gap-1" aria-hidden>
                  {Array.from({ length: segments }, (_, i) => (
                    <span
                      key={i}
                      className="h-1.5 flex-1 max-w-6 rounded-full"
                      style={{ background: i < p.value ? c.solid : '#e2e8f0' }}
                    />
                  ))}
                </div>
              )}
            </div>
            {mark && <div className="shrink-0 flex justify-end">{mark}</div>}
          </div>
        );
      })}
    </div>
  );
};

/**
 * Who plays a team's n-th move: members take turns in order. A team with no members is the computer (undefined).
 */
export function playerOf(team: Team, moveNumber: number): Participant | undefined {
  return team.members.length ? team.members[moveNumber % team.members.length] : undefined;
}
