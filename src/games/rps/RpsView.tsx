import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Crown, Hourglass, Swords } from 'lucide-react';
import { GameViewProps } from '../../types';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useElementWidth, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import {
  FINALE_INTRO,
  Hand,
  MARK_KO,
  Mark,
  RpsEvent,
  RpsGame,
  RpsGroup,
  RpsPair,
  RpsPlayer,
  groupLabel,
} from './engine';
import { meta } from './meta';
import { rpsSfx } from './sfx';
import { Mood, discStyle, emojiOf } from '../../data/roster';
import { rankWord } from '../../data/betItems';

const HAND_EMOJI: Record<Hand, string> = { rock: '✊', scissors: '✌️', paper: '✋' };
const HAND_KO: Record<Hand, string> = { rock: '바위', scissors: '가위', paper: '보' };
const MARK_CLASS: Record<Mark, string> = {
  win: 'bg-emerald-500 text-white',
  lose: 'bg-slate-400 text-white',
  draw: 'bg-amber-400 text-amber-950',
  bye: 'bg-sky-500 text-white',
  byeLose: 'bg-slate-400 text-white',
};

interface Banner {
  key: string;
  text: string;
  sub?: string;
  tone: 'plain' | 'chant' | 'draw' | 'win' | 'finale' | 'verdict';
}

export const RpsView: React.FC<GameViewProps> = ({ participants, targetRank, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const onFinishRef = useLatest(onFinish);
  const { nameOf } = usePlayers(participants);

  const n = participants.length;
  const gameRef = useRef<RpsGame | null>(null);
  if (!gameRef.current) gameRef.current = new RpsGame(participants, targetRank);
  const game = gameRef.current;
  const target = game.target;
  const targetWord = rankWord(target, n);

  const [, setTick] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [lockedId, setLockedId] = useState('');
  const [winner, setWinner] = useState('');
  const [banner, setBanner] = useState<Banner>({ key: 'ready', text: '짝을 기다리는 중', tone: 'plain' });
  /** Bumps on every beat / reveal so the hand animations run after React paints them */
  const [beatSeq, setBeatSeq] = useState(0);
  const [revealSeq, setRevealSeq] = useState(0);
  /** Bumps on a tied finale throw (stage shake) */
  const [tieSeq, setTieSeq] = useState(0);

  const boardRef = useRef<HTMLDivElement>(null);
  const cardEls = useRef(new Map<string, HTMLElement>()).current;
  const rects = useRef(new Map<string, { x: number; y: number }>()).current;
  const boardW = useElementWidth(boardRef, 360);
  const [reducedMotion] = useState(prefersReducedMotion);

  /** Frame-loop state that lives across renders */
  const loop = useRef({ lastUi: 0, finished: false, drumStop: null as (() => void) | null }).current;

  // Leaving the screen cuts the finale drumroll
  useEffect(() => () => loop.drumStop?.(), [loop]);

  const handle = (e: RpsEvent) => {
    if (e.type === 'round') {
      const open = game.open.filter((g) => !g.held);
      const pairs = open.reduce((s, g) => s + g.pairs.length, 0);
      const byes = open.filter((g) => g.bye).length;
      const held = game.open.some((g) => g.held);
      setBanner({
        key: `r${e.round}`,
        text: `${e.round}라운드`,
        sub: `${pairs}쌍 대결${byes ? ` · 부전승 ${byes}명` : ''}${held ? ` · ${target}등 결정전은 마지막` : ''}`,
        tone: 'plain',
      });
    } else if (e.type === 'finale') {
      const who = game.targetGroup?.hi === target ? '진 사람이' : '이긴 사람이';
      setBanner({
        key: 'finale',
        text: '운명의 결정전',
        sub: `${nameOf(e.a)} vs ${nameOf(e.b)} · ${who} ${targetWord}`,
        tone: 'finale',
      });
      loop.drumStop?.();
      loop.drumStop = reducedMotion ? null : sound.playDrumroll(FINALE_INTRO / (fastRef.current ? 2 : 1));
      sound.playWhistle();
    } else if (e.type === 'beat') {
      setBeatSeq((s) => s + 1);
      if (e.finale) {
        const throwNo = game.finalePair?.throws ?? 0;
        rpsSfx.finaleBeat(e.step, throwNo);
        setBanner({
          key: `fb${game.throwCount}-${e.step}`,
          text: e.step === 0 ? '가위…' : '바위…',
          sub: throwNo ? `다시 한 번 · ${throwNo + 1}번째` : `${target}등이 정해지는 한 판`,
          tone: 'finale',
        });
      } else {
        rpsSfx.beat(e.step, e.retry);
        setBanner({
          key: `b${game.round}-${game.throwCount}-${e.step}`,
          text: e.step === 0 ? '가위…' : '바위…',
          sub: e.retry ? '비긴 짝만 다시' : undefined,
          tone: 'chant',
        });
      }
    } else if (e.type === 'reveal') {
      rpsSfx.reveal();
      setRevealSeq((s) => s + 1);
      if (e.finale) {
        if (e.draws) {
          rpsSfx.draw(later);
          setTieSeq((s) => s + 1);
          setBanner({
            key: `fv${game.throwCount}`,
            text: '보! 또 비겼다!',
            sub: `${e.throws + 1}번째 승부로`,
            tone: 'draw',
          });
        }
        // a decisive finale throw is announced by the verdict event right after
        return;
      }
      if (e.wins) rpsSfx.decided(later);
      if (e.draws) rpsSfx.draw(later);
      setBanner({
        key: `v${game.throwCount}`,
        text: e.draws ? '보! 또!' : '보!',
        sub: e.draws ? `비긴 ${e.draws}쌍은 다시` : e.pairs > 1 ? `${e.wins}쌍 승부 결정` : '승부 결정',
        tone: e.draws ? 'draw' : 'chant',
      });
    } else if (e.type === 'verdict') {
      loop.drumStop?.();
      loop.drumStop = null;
      setLockedId(e.target);
      sound.playReveal();
      later(() => sound.playBusted(), 450);
      setBanner({
        key: 'verdict',
        text: `${nameOf(e.target)} ${target}등`,
        sub: `${nameOf(e.winner)} 승 · ${nameOf(e.loser)} 패`,
        tone: 'verdict',
      });
    } else if (e.type === 'split') {
      if (e.decided.length && !game.finale) rpsSfx.ranked();
    } else if (e.type === 'finish') {
      loop.finished = true;
      const first = game.players.find((p) => p.rank === 1);
      const hit = game.players.find((p) => p.rank === target);
      if (hit) setLockedId(hit.participant.id);
      if (first) setWinner(first.participant.id);
      if (n === 1 && first) {
        setBanner({ key: 'win', text: `${first.participant.name} 1등`, sub: '혼자 참가', tone: 'win' });
      }
      setElapsed(game.elapsed);
      later(() => celebrate({ particles: 90, spread: 80 }), 300);
      later(() => onFinishRef.current(game.results()), 1800);
    }
  };

  useGameLoop((dt, ts) => {
    if (loop.finished) return;
    const ev = game.update(dt * (fastRef.current ? 2 : 1));
    for (const e of ev) handle(e);
    if (ev.length) setTick((t) => t + 1);
    if (!loop.finished && ts - loop.lastUi > 100) {
      loop.lastUi = ts;
      setElapsed(game.elapsed);
    }
  }, started);

  // ---- FLIP: cards glide from their old spot when groups split and re-pair ----
  const layoutKey = `${game.round}|${game.groups.length}|${game.finale}`;
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const reduce = prefersReducedMotion();
    const b = board.getBoundingClientRect();
    for (const [id, el] of cardEls) {
      const r = el.getBoundingClientRect();
      const pos = { x: r.left - b.left, y: r.top - b.top };
      const prev = rects.get(id);
      if (prev && !reduce) {
        const dx = prev.x - pos.x;
        const dy = prev.y - pos.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) {
          el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], {
            duration: 420,
            easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          });
        }
      }
      rects.set(id, pos);
    }
  }, [layoutKey, boardW, cardEls, rects]);

  // fists pump on each chant beat
  useLayoutEffect(() => {
    if (!beatSeq || prefersReducedMotion()) return;
    boardRef.current?.querySelectorAll<HTMLElement>('[data-pump]').forEach((el) => {
      const big = el.dataset.pump === 'big';
      el.animate(
        [
          { transform: 'translateY(0)' },
          { transform: `translateY(${big ? -22 : -7}px)`, offset: 0.35 },
          { transform: 'translateY(0)' },
        ],
        { duration: big ? 420 : 260, easing: 'ease-out' },
      );
    });
  }, [beatSeq]);

  // revealed hands pop in
  useLayoutEffect(() => {
    if (!revealSeq) return;
    const reduce = prefersReducedMotion();
    boardRef.current
      ?.querySelectorAll<HTMLElement>('[data-fresh]')
      .forEach((el) =>
        el.animate(
          reduce
            ? [{ opacity: 0.3 }, { opacity: 1 }]
            : [{ transform: 'scale(0.4)' }, { transform: 'scale(1.25)', offset: 0.55 }, { transform: 'scale(1)' }],
          { duration: 260, easing: 'ease-out' },
        ),
      );
  }, [revealSeq]);

  // ---- derived UI ----
  const small = boardW < 520;
  const decidedCount = game.players.filter((p) => p.rank !== undefined).length;
  const throwingIds = new Set(game.throwing.flatMap((p) => [p.a, p.b]));
  const chanting = game.phase === 'chant' || game.phase === 'pair';

  const targetGroup = game.targetGroup;
  const held = targetGroup?.held ? targetGroup : undefined;
  const finalePair = game.finalePair;
  const duel = finalePair ? [finalePair.a, finalePair.b] : held ? held.members : [];

  let danger: React.ReactNode = null;
  if (lockedId) {
    danger = <DangerPill locked label="당첨 확정:" name={nameOf(lockedId)} />;
  } else if (game.finale) {
    danger = (
      <DangerPill locked={false} pulse label={`운명의 결정전 · ${target}등:`} name={duel.map(nameOf).join(' vs ')} />
    );
  } else if (held) {
    danger = <DangerPill locked={false} label={`${target}등 결정전 대기:`} name={duel.map(nameOf).join(' vs ')} />;
  } else if (started && targetGroup) {
    danger = (
      <div className="px-3 py-1 rounded-full text-xs font-bold border bg-rose-50 text-rose-800 border-rose-200 whitespace-nowrap">
        💸 {target}등 후보 <span className="font-black tabular-nums">{targetGroup.members.length}</span>명
      </div>
    );
  }
  const hot = new Set(lockedId ? [lockedId] : duel);

  const avatar = small ? 34 : 56;

  const disc = (pl: RpsPlayer, size: number, ring: string, mood: Mood = 'normal') => (
    <div
      className={`relative rounded-full border-2 overflow-hidden flex items-center justify-center ${ring}`}
      style={{ ...discStyle(pl.participant), width: size, height: size }}
    >
      <div style={{ width: 80, height: 80, transform: `scale(${(size * 0.92) / 80})` }} className="shrink-0">
        <MemberCharacter participant={pl.participant} size="lg" mood={mood} showDust={false} />
      </div>
    </div>
  );

  const card = (pl: RpsPlayer, opts: { faded?: boolean } = {}) => {
    const id = pl.participant.id;
    const isHot = hot.has(id);
    const mark = pl.mark;
    return (
      <div
        key={id}
        ref={(el) => {
          if (el) cardEls.set(id, el);
          else cardEls.delete(id);
        }}
        className={`relative flex flex-col items-center shrink-0 ${small ? 'w-10' : 'w-16'} ${opts.faded ? 'opacity-55' : ''}`}
      >
        {disc(
          pl,
          avatar,
          isHot ? 'ring-[3px] ring-rose-500' : mark === 'win' ? 'ring-2 ring-emerald-400' : '',
          mark === 'win' || mark === 'bye'
            ? 'happy'
            : mark === 'lose' || mark === 'byeLose'
              ? 'dizzy'
              : isHot
                ? 'sweat'
                : 'normal',
        )}
        {mark && mark !== 'draw' && mark !== 'bye' && mark !== 'byeLose' && (
          <span
            className={`absolute -top-1 ${small ? '-right-1.5' : '-right-1'} px-1 rounded-full text-[9px] sm:text-[10px] font-black leading-4 shadow-xs whitespace-nowrap ${MARK_CLASS[mark]}`}
          >
            {MARK_KO[mark]}
          </span>
        )}
        <span
          className={`mt-0.5 max-w-full truncate px-0.5 rounded text-[10px] sm:text-xs font-bold leading-4 ${
            isHot ? 'bg-rose-600 text-white' : 'text-slate-800'
          }`}
        >
          {pl.participant.name}
        </span>
      </div>
    );
  };

  const handCell = (
    hand: Hand | null,
    opts: { mirror?: boolean; pump: boolean; lost?: boolean; fresh: boolean; title: string },
  ) => (
    <div
      className={`flex items-center justify-center shrink-0 ${small ? 'w-7 text-2xl' : 'w-12 text-[2.6rem]'} leading-none ${
        opts.lost ? 'opacity-40 grayscale' : ''
      }`}
      aria-label={opts.title}
      role="img"
    >
      <span
        {...(opts.pump ? { 'data-pump': '' } : {})}
        {...(opts.fresh ? { 'data-fresh': '' } : {})}
        className="inline-block"
      >
        <span className="inline-block" style={opts.mirror ? { transform: 'scaleX(-1)' } : undefined}>
          {hand ? HAND_EMOJI[hand] : '✊'}
        </span>
      </span>
    </div>
  );

  const pairView = (p: RpsPair) => {
    const A = game.player(p.a)!;
    const B = game.player(p.b)!;
    const throwing = throwingIds.has(p.a);
    const draw = A.mark === 'draw';
    const fresh = throwing && game.phase === 'hold';
    return (
      <div
        key={`${p.a}-${p.b}`}
        className={`relative flex items-center gap-0.5 sm:gap-1 rounded-xl border px-1 py-1 sm:px-1.5 sm:py-1.5 ${
          draw ? 'bg-amber-50 border-amber-300' : 'bg-white border-amber-200/80'
        }`}
      >
        {card(A, { faded: A.mark === 'lose' })}
        {handCell(A.hand, {
          pump: throwing && chanting,
          lost: A.mark === 'lose',
          fresh,
          title: A.hand ? `${A.participant.name} ${HAND_KO[A.hand]}` : `${A.participant.name} 준비`,
        })}
        {handCell(B.hand, {
          mirror: true,
          pump: throwing && chanting,
          lost: B.mark === 'lose',
          fresh,
          title: B.hand ? `${B.participant.name} ${HAND_KO[B.hand]}` : `${B.participant.name} 준비`,
        })}
        {card(B, { faded: B.mark === 'lose' })}
        {draw && game.phase === 'hold' && (
          <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 rounded-full bg-amber-400 text-amber-950 text-[10px] font-black leading-4 shadow-xs animate-pop-in">
            또!
          </span>
        )}
      </div>
    );
  };

  const groupView = (g: RpsGroup) => {
    const hasTarget = !lockedId && g.lo <= target && target <= g.hi;
    const members = g.members.map((id) => game.player(id)!);
    return (
      <section
        key={`g${g.id}`}
        className={`flex-auto min-w-0 rounded-2xl border p-1 sm:p-2 ${
          hasTarget ? 'border-rose-300 bg-rose-50/50 border-dashed' : 'border-amber-200 bg-white/70'
        }`}
        aria-label={g.held ? `${groupLabel(g)} 대기` : groupLabel(g)}
      >
        <div className="flex items-center justify-center gap-1.5 mb-1 sm:mb-1.5">
          <span className="text-[11px] sm:text-xs font-black text-amber-900">{groupLabel(g)}</span>
          {hasTarget && (
            <span className="px-1.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold leading-4">
              💸 {target}등
            </span>
          )}
        </div>
        {g.held ? (
          <div className="flex items-center justify-center gap-1 sm:gap-2">
            {card(members[0])}
            <div className="flex flex-col items-center text-rose-600 px-0.5">
              <Hourglass
                className={`w-4 h-4 sm:w-5 sm:h-5 ${prefersReducedMotion() ? '' : 'animate-pulse'}`}
                aria-hidden
              />
              <span className="text-[10px] sm:text-[11px] font-black leading-4 whitespace-nowrap">마지막에</span>
            </div>
            {card(members[1])}
          </div>
        ) : (
          <div className="flex flex-wrap justify-center gap-1 sm:gap-1.5 pt-0.5">
            {g.pairs.length ? (
              <>
                {g.pairs.map(pairView)}
                {g.bye && (
                  <div
                    className={`flex flex-col items-center justify-center rounded-xl border px-1.5 py-1 sm:py-1.5 ${
                      g.byeDown ? 'border-slate-200 bg-slate-50' : 'border-sky-200 bg-sky-50'
                    }`}
                  >
                    <span
                      className={`text-[10px] sm:text-[11px] font-black leading-4 ${g.byeDown ? 'text-slate-500' : 'text-sky-700'}`}
                    >
                      {g.byeDown ? '부전패' : '부전승'}
                    </span>
                    {card(game.player(g.bye)!)}
                  </div>
                )}
              </>
            ) : (
              members.map((pl) => card(pl))
            )}
          </div>
        )}
      </section>
    );
  };

  const chipView = (g: RpsGroup) => {
    const pl = game.player(g.members[0])!;
    const id = pl.participant.id;
    const isHot = lockedId === id;
    const isFirst = g.lo === 1;
    return (
      <div
        key={`c${id}`}
        ref={(el) => {
          if (el) cardEls.set(id, el);
          else cardEls.delete(id);
        }}
        className={`flex-none flex items-center gap-1 self-center pl-1 pr-2 py-0.5 rounded-full border shadow-xs text-xs font-bold ${
          isHot
            ? 'bg-rose-600 text-white border-rose-700'
            : isFirst
              ? 'bg-amber-400 text-amber-950 border-amber-500'
              : 'bg-white text-slate-800 border-slate-200'
        }`}
      >
        <span
          className={`animate-pop-in px-1.5 rounded-full font-black tabular-nums -rotate-6 ${
            isHot ? 'bg-white text-rose-600' : isFirst ? 'bg-white/80 text-amber-700' : 'bg-rose-50 text-rose-600'
          }`}
        >
          {isFirst ? <Crown className="inline w-3 h-3 -mt-0.5 mr-0.5" aria-hidden /> : null}
          {g.lo}등
        </span>
        <span aria-hidden>{emojiOf(pl.participant)}</span>
        <span className="truncate max-w-[5rem]">{pl.participant.name}</span>
      </div>
    );
  };

  /** 운명의 결정전: the bet-rank pair alone under a spotlight */
  const finaleView = () => {
    const p = finalePair!;
    const A = game.player(p.a)!;
    const B = game.player(p.b)!;
    const reveal = game.phase === 'hold';
    const draw = reveal && A.mark === 'draw';
    const size = small ? 72 : 136;
    const side = (pl: RpsPlayer) => {
      const id = pl.participant.id;
      const isTarget = lockedId === id;
      const ring = isTarget
        ? 'ring-4 ring-rose-500'
        : pl.mark === 'win'
          ? 'ring-4 ring-emerald-400'
          : pl.mark === 'lose'
            ? 'ring-4 ring-slate-500'
            : 'ring-4 ring-yellow-300/80 shadow-[0_0_40px_rgba(253,224,71,0.45)]';
      return (
        <div
          key={id}
          ref={(el) => {
            if (el) cardEls.set(id, el);
            else cardEls.delete(id);
          }}
          className={`relative flex flex-col items-center min-w-0 ${pl.mark === 'lose' && !isTarget ? 'opacity-70' : ''}`}
        >
          {disc(
            pl,
            size,
            ring,
            isTarget ? 'shock' : pl.mark === 'win' ? 'happy' : pl.mark === 'lose' ? 'dizzy' : 'sweat',
          )}
          {pl.rank !== undefined && (
            <span
              className={`absolute -top-2 -right-2 px-2 rounded-full text-xs sm:text-sm font-black leading-6 shadow animate-pop-in whitespace-nowrap ${
                isTarget ? 'bg-rose-600 text-white' : 'bg-emerald-500 text-white'
              }`}
            >
              {isTarget ? `💸 ${pl.rank}등` : `${pl.rank}등`}
            </span>
          )}
          <span
            className={`mt-1.5 max-w-[7.5rem] truncate px-1.5 rounded-md text-sm sm:text-lg font-black ${
              isTarget ? 'bg-rose-600 text-white' : 'text-white'
            }`}
          >
            {pl.participant.name}
          </span>
        </div>
      );
    };
    const bigHand = (pl: RpsPlayer, mirror: boolean) => (
      <div
        className={`flex items-center justify-center leading-none ${small ? 'w-14 text-5xl' : 'w-28 text-8xl'} ${
          pl.mark === 'lose' ? 'opacity-40 grayscale' : ''
        }`}
        role="img"
        aria-label={pl.hand ? `${pl.participant.name} ${HAND_KO[pl.hand]}` : `${pl.participant.name} 준비`}
      >
        <span
          {...(game.phase === 'chant' ? { 'data-pump': 'big' } : {})}
          {...(reveal ? { 'data-fresh': '' } : {})}
          className="inline-block"
        >
          <span className="inline-block" style={mirror ? { transform: 'scaleX(-1)' } : undefined}>
            {pl.hand ? HAND_EMOJI[pl.hand] : '✊'}
          </span>
        </span>
      </div>
    );
    return (
      <section
        key={`finale-${tieSeq}`}
        className={`relative w-full rounded-2xl border-2 border-yellow-300/40 bg-[radial-gradient(ellipse_at_center,_rgba(253,224,71,0.18),_rgba(15,23,42,0)_65%)] px-2 py-4 sm:py-6 ${
          tieSeq ? 'animate-shake' : ''
        }`}
        aria-label={`운명의 결정전 ${target}등`}
      >
        <div className="flex items-center justify-center gap-1.5 mb-3 sm:mb-4 text-yellow-300">
          <Swords className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden />
          <span className="text-xs sm:text-sm font-black">
            {groupLabel(game.finaleMatch!.group)} ·{' '}
            {game.finaleMatch!.group.hi === target ? `진 사람이 ${targetWord}` : `이긴 사람이 ${targetWord}`}
          </span>
          {p.throws > 0 && !p.winner && (
            <span className="px-1.5 rounded-full bg-amber-400 text-amber-950 text-[10px] sm:text-xs font-black leading-4 sm:leading-5">
              연장 {p.throws}차
            </span>
          )}
        </div>
        <div className="flex items-center justify-center gap-1 sm:gap-4">
          {side(A)}
          {bigHand(A, false)}
          <span className={`font-black text-rose-400 ${small ? 'text-lg' : 'text-4xl'}`} aria-hidden>
            VS
          </span>
          {bigHand(B, true)}
          {side(B)}
        </div>
        {draw && (
          <div className="absolute inset-x-0 bottom-1 sm:bottom-2 flex justify-center pointer-events-none">
            <span className="px-3 rounded-full bg-amber-400 text-amber-950 text-sm sm:text-base font-black leading-7 shadow animate-pop-in">
              비김! 한 번 더
            </span>
          </div>
        )}
      </section>
    );
  };

  // live ranking: final ranks first by rank, then open groups by range
  const groupOf = new Map<string, RpsGroup>();
  for (const g of game.groups) for (const id of g.members) groupOf.set(id, g);
  const rows = [...game.players].sort((a, b) => {
    const ra = a.rank ?? groupOf.get(a.participant.id)?.lo ?? 0;
    const rb = b.rank ?? groupOf.get(b.participant.id)?.lo ?? 0;
    return ra - rb || a.seat - b.seat;
  });

  const finaleOn = game.finale && !!finalePair;
  const bannerTone: Record<Banner['tone'], string> = {
    plain: 'text-amber-900',
    chant: 'text-rose-600',
    draw: 'text-amber-500',
    win: 'text-amber-600',
    finale: 'text-yellow-300',
    verdict: 'text-rose-400',
  };

  return (
    <GameShell
      game={meta}
      count={count}
      goText="가위바위보 시작!"
      elapsed={elapsed}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        <>
          {game.round > 0 && (
            <span className="text-xs font-semibold text-slate-500">
              {game.finale ? (
                <span className="text-rose-600 font-extrabold">결정전</span>
              ) : (
                <>
                  <span className="text-slate-800 font-extrabold">{game.round}</span>라운드
                </>
              )}
            </span>
          )}
          <span className="text-xs font-semibold text-slate-500">
            확정 <span className="text-emerald-600 font-extrabold">{decidedCount}</span> / {n}명
          </span>
        </>
      }
      danger={danger}
    >
      <div className="flex flex-col md:flex-row gap-3 flex-1 items-stretch md:items-start md:justify-center">
        <div className="w-full md:max-w-[900px] min-w-0 md:flex-1">
          <div
            ref={boardRef}
            data-round={game.round}
            data-phase={game.phase}
            data-finale={game.finale ? '' : undefined}
            className={`relative w-full rounded-3xl border-2 shadow-inner p-1.5 sm:p-3 transition-colors duration-700 ${
              finaleOn ? 'bg-slate-900 border-slate-700' : 'bg-amber-100/60 border-amber-300/80'
            }`}
          >
            <div className="h-12 sm:h-16 flex flex-col items-center justify-center text-center" aria-live="polite">
              <div
                key={banner.key}
                className={`animate-pop-in flex items-center gap-1.5 text-2xl sm:text-4xl font-black leading-tight ${bannerTone[banner.tone]}`}
              >
                {banner.tone === 'win' && <Crown className="w-6 h-6 sm:w-8 sm:h-8 text-amber-500" aria-hidden />}
                {banner.tone === 'finale' && <Swords className="w-6 h-6 sm:w-8 sm:h-8" aria-hidden />}
                <span>{banner.text}</span>
              </div>
              {banner.sub && (
                <div
                  className={`text-[11px] sm:text-sm font-bold leading-4 sm:leading-5 ${finaleOn ? 'text-slate-300' : 'text-slate-500'}`}
                >
                  {banner.sub}
                </div>
              )}
            </div>
            {finaleOn ? (
              <div className="flex flex-col items-center gap-2 sm:gap-3">
                {finaleView()}
                <div className="flex flex-wrap justify-center gap-1 sm:gap-1.5">
                  {game.groups.filter((g) => g.members.length === 1).map(chipView)}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-stretch justify-center gap-1.5 sm:gap-2">
                {game.groups.map((g) => (g.members.length > 1 ? groupView(g) : chipView(g)))}
              </div>
            )}
          </div>
        </div>

        <ol
          className="w-full md:w-60 shrink-0 bg-white/95 rounded-2xl border border-amber-200 p-2 grid grid-cols-2 md:grid-cols-1 gap-1 content-start"
          aria-label="실시간 순위"
        >
          {rows.map((pl) => {
            const id = pl.participant.id;
            const g = groupOf.get(id);
            const final = pl.rank !== undefined;
            const isHot = hot.has(id);
            return (
              <li
                key={id}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-xs transition-colors ${
                  isHot ? 'bg-rose-100 ring-1 ring-rose-400' : final ? 'bg-amber-50' : 'bg-slate-50'
                }`}
              >
                <span
                  className={`min-w-[2.25rem] text-center font-black tabular-nums ${final ? 'text-rose-500' : 'text-slate-400'}`}
                >
                  {final ? `${pl.rank}등` : g ? `${g.lo}~${g.hi}` : '–'}
                </span>
                <span aria-hidden>{emojiOf(pl.participant)}</span>
                <span className="font-bold truncate flex-1 text-slate-800">{pl.participant.name}</span>
                <span
                  className={`shrink-0 text-[11px] font-bold ${
                    final
                      ? 'text-slate-400'
                      : g?.held
                        ? 'text-rose-600'
                        : pl.mark === 'win' || pl.mark === 'bye'
                          ? 'text-emerald-700'
                          : pl.mark === 'lose' || pl.mark === 'byeLose'
                            ? 'text-slate-500'
                            : 'text-amber-700'
                  }`}
                >
                  {winner === id ? (
                    <Crown className="w-3.5 h-3.5 text-amber-500" aria-label="1등" />
                  ) : final ? (
                    '확정'
                  ) : g?.held ? (
                    '대기'
                  ) : pl.mark ? (
                    MARK_KO[pl.mark]
                  ) : (
                    ''
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </GameShell>
  );
};
