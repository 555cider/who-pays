import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Crown, Target } from 'lucide-react';
import { GameViewProps } from '../../types';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { groupWord, rankWord } from '../../data/betItems';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { celebrate, useElementSize, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { StageBoard, StageCard, StageLayout, type StageRow } from '../stage/Stage';
import { Arena } from './Arena';
import { FINALE_INTRO, MARK_KO, RpsEvent, RpsGame, RpsGroup, RpsPlayer } from './engine';
import { meta } from './meta';
import { rpsSfx } from './sfx';

/** The big word over the field (가위… 바위… 보!) and the line under it */
interface Call {
  key: string;
  text: string;
  sub?: string;
  color: string;
}
const CALL = { plain: '#FFFFFF', reveal: '#FFD43B', draw: '#FF9F43', final: '#FFD43B' };

export const RpsView: React.FC<GameViewProps> = ({ participants, targetRank, targetCount, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const onFinishRef = useLatest(onFinish);
  const { nameOf } = usePlayers(participants);

  const n = participants.length;
  const gameRef = useRef<RpsGame | null>(null);
  if (!gameRef.current) gameRef.current = new RpsGame(participants, targetRank, undefined, targetCount);
  const game = gameRef.current;
  const target = game.target;
  const multi = game.count > 1;
  /** The bet in words: 3등, 꼴등, 1·2등, 꼴등 2명 */
  const targetWord = groupWord(target, game.count, n);
  /** The rank the 결정전 hands to the finalist who pays (several winners: the band's edge rank) */
  const stakeWord = rankWord(multi ? (game.inBand(game.edge) ? game.edge : game.edge + 1) : target, n);

  const [tick, setTick] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  /** Every bet rank is settled (the finale's verdict, or the end) */
  const [locked, setLocked] = useState(false);
  const [call, setCall] = useState<Call | null>(null);
  /** The verdict's card, a beat after the deciding hands */
  const [card, setCard] = useState<{ title: string; sub: string } | null>(null);
  /** Bumps on every beat / reveal so the hand animations run after React paints them */
  const [beat, setBeat] = useState({ seq: 0, ms: 0 });
  const [revealSeq, setRevealSeq] = useState(0);
  /** Bumps on a finale throw (stage shake, stronger when it decides) */
  const [hit, setHit] = useState({ seq: 0, big: false });

  const [reducedMotion] = useState(prefersReducedMotion);
  const fieldRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(fieldRef, { w: 360, h: 360 });
  // the stage's own breakpoint and pixel (stage.css); a resize of the field re-reads them
  const wide = window.matchMedia('(min-width: 1024px)').matches;
  const su = wide ? Math.min(2.4, Math.max(0.85, Math.min(window.innerWidth / 1280, window.innerHeight / 720))) : 1;

  /** Frame-loop state that lives across renders */
  const loop = useRef({ lastUi: 0, finished: false, drumStop: null as (() => void) | null }).current;

  // Leaving the screen cuts the finale drumroll
  useEffect(() => () => loop.drumStop?.(), [loop]);

  const handle = (e: RpsEvent) => {
    const speed = fastRef.current ? 2 : 1;
    if (e.type === 'round') {
      const open = game.open.filter((g) => !g.held);
      const pairs = open.reduce((s, g) => s + g.pairs.length, 0);
      const byes = open.reduce((s, g) => s + g.byes.length, 0);
      const held = game.open.some((g) => g.held);
      setCall({
        key: `r${e.round}`,
        text: `${e.round}라운드`,
        sub: `${pairs}쌍 대결${byes ? ` · 부전승 ${byes}명` : ''}${held ? ` · ${stakeWord} 결정전은 마지막` : ''}`,
        color: CALL.plain,
      });
    } else if (e.type === 'finale') {
      setCall({ key: 'finale', text: '운명의 결정전', color: CALL.final });
      loop.drumStop?.();
      loop.drumStop = reducedMotion ? null : sound.playDrumroll(FINALE_INTRO / speed);
      sound.playWhistle();
    } else if (e.type === 'beat') {
      setBeat((b) => ({ seq: b.seq + 1, ms: (game.chantTime * 500) / speed }));
      const text = e.step === 0 ? '가위…' : '바위…';
      const key = `b${game.round}-${game.throwCount}-${e.step}`;
      if (e.finale) {
        const throwNo = game.finalePair?.throws ?? 0;
        rpsSfx.finaleBeat(e.step, throwNo);
        setCall({ key, text, sub: throwNo ? `다시 한 번 · ${throwNo + 1}번째` : undefined, color: CALL.final });
      } else {
        rpsSfx.beat(e.step, e.retry);
        setCall({ key, text, sub: e.retry ? '비긴 짝만 다시' : undefined, color: CALL.plain });
      }
    } else if (e.type === 'reveal') {
      rpsSfx.reveal();
      setRevealSeq((s) => s + 1);
      const key = `v${game.throwCount}`;
      if (e.finale) {
        setHit((h) => ({ seq: h.seq + 1, big: !e.draws }));
        if (e.draws) {
          rpsSfx.draw(later);
          setCall({ key, text: '보! 또 비겼다!', sub: `${e.throws + 1}번째 승부로`, color: CALL.draw });
        } else {
          // who pays is told by the verdict's card right after
          setCall({ key, text: '보!', color: CALL.reveal });
        }
        return;
      }
      if (e.wins) rpsSfx.decided(later);
      if (e.draws) rpsSfx.draw(later);
      setCall({
        key,
        text: e.draws ? '보! 또!' : '보!',
        sub: e.draws ? `비긴 ${e.draws}쌍은 다시` : e.pairs > 1 ? `${e.wins}쌍 승부 결정` : '승부 결정',
        color: e.draws ? CALL.draw : CALL.reveal,
      });
    } else if (e.type === 'verdict') {
      loop.drumStop?.();
      loop.drumStop = null;
      setLocked(true);
      sound.playReveal();
      later(() => sound.playBusted(), 450);
      later(() => {
        setCall(null);
        setCard({
          title: multi ? `${nameOf(e.target)} 당첨` : `${nameOf(e.target)} ${targetWord}`,
          sub: `${nameOf(e.winner)} 승 · ${nameOf(e.loser)} 패${multi ? ` · ${targetWord} 확정` : ''}`,
        });
      }, 900 / speed);
    } else if (e.type === 'split') {
      if (e.decided.length && !game.finale) rpsSfx.ranked();
    } else if (e.type === 'finish') {
      loop.finished = true;
      setLocked(true);
      if (n === 1) setCard({ title: `${participants[0].name} 1등`, sub: '혼자 참가' });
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

  const all = (sel: string) => [...(fieldRef.current?.querySelectorAll<HTMLElement>(sel) ?? [])];

  // arms swing up and down on each chant beat, bodies dip with them
  useLayoutEffect(() => {
    if (!beat.seq || reducedMotion) return;
    const opts = { duration: Math.min(beat.ms, 900), easing: 'ease-in-out' };
    for (const el of all('[data-pump]'))
      el.animate(
        [
          { transform: 'rotate(0)' },
          { transform: 'rotate(-34deg)', offset: 0.42 },
          { transform: 'rotate(9deg)', offset: 0.72 },
          { transform: 'rotate(0)' },
        ],
        opts,
      );
    for (const el of all('[data-ready]'))
      el.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'translateY(-5px) scale(0.97, 1.05)', offset: 0.42 },
          { transform: 'scale(1.07, 0.9)', offset: 0.74 },
          { transform: 'scale(1)' },
        ],
        opts,
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat]);

  // the hands come out together; winners hop
  useLayoutEffect(() => {
    if (!revealSeq) return;
    for (const el of all('[data-fresh]'))
      el.animate(
        reducedMotion
          ? [{ opacity: 0.3 }, { opacity: 1 }]
          : [
              { transform: 'rotate(-30deg) scale(0.7)' },
              { transform: 'rotate(5deg) scale(1.22)', offset: 0.5 },
              { transform: 'none' },
            ],
        { duration: 280, easing: 'ease-out' },
      );
    if (reducedMotion) return;
    const hop = (el: HTMLElement, high: number, delay: number, iterations: number) =>
      el.animate(
        [
          { transform: 'scale(1.06, 0.92)' },
          { transform: `translateY(${-high}px) scale(0.97, 1.05)`, offset: 0.45 },
          { transform: 'scale(1.06, 0.92)' },
        ],
        { duration: 340, delay, iterations, easing: 'ease-in-out' },
      );
    for (const el of all('[data-won]')) hop(el, 16, 180, game.finale ? 4 : 2);
    if (game.finale && game.finalePair?.winner)
      all('[data-body="done"]').forEach((el, i) => hop(el, 14, 120 + (i % 3) * 90, 4));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealSeq]);

  useLayoutEffect(() => {
    if (!hit.seq) return;
    flashRef.current?.animate([{ opacity: reducedMotion ? 0.25 : hit.big ? 0.8 : 0.45 }, { opacity: 0 }], {
      duration: hit.big ? 600 : 320,
      easing: 'ease-out',
    });
    if (reducedMotion) return;
    const k = hit.big ? 1.3 : 0.7;
    fieldRef.current?.animate(
      [0, -8, 7, -5, 4, 0].map((x, i) => ({ transform: `translate(${x * k}px, ${(i % 2 ? 4 : -4) * (x ? k : 0)}px)` })),
      { duration: 420, easing: 'ease-out' },
    );
  }, [hit, reducedMotion]);

  // ---- derived UI ----
  const decidedCount = game.players.filter((p) => p.rank !== undefined).length;
  const targetGroup = game.targetGroup;
  const held = targetGroup?.held ? targetGroup : undefined;
  const finalePair = game.finalePair;
  /** Players holding a bet rank so far (several winners: some are settled before the finale) */
  const payerIds = game.payers.map((p) => p.participant.id);
  const paid = new Set(payerIds);
  const duel = new Set(finalePair ? [finalePair.a, finalePair.b] : (held?.members ?? []));

  /** Tied throws of the 결정전 so far */
  const extra = finalePair && finalePair.throws > 0 && !finalePair.winner ? `연장 ${finalePair.throws}차` : '';

  let danger: React.ReactNode = null;
  if (locked) {
    danger = <DangerPill locked label="당첨 확정:" name={payerIds.map(nameOf).join('·')} />;
  } else if (held) {
    // a phone's HUD has no room for the names; the two wait on the field under their 대기 tags
    danger = wide ? (
      <DangerPill locked={false} label={`${stakeWord} 결정전 대기:`} name={held.members.map(nameOf).join(' vs ')} />
    ) : (
      <div className="stage-chip" data-tone="pay">
        {stakeWord} 결정전 대기
      </div>
    );
  } else if (started && targetGroup) {
    // several winners: how many of this group still get a bet rank
    const seats = multi ? Math.min(targetGroup.hi, target + game.count - 1) - Math.max(targetGroup.lo, target) + 1 : 1;
    const left = targetGroup.members.length;
    danger = (
      <div className="stage-chip">
        {multi ? `${targetWord} · 남은 ${left}명 중 ${seats}명` : `${targetWord} 후보 ${left}명`}
      </div>
    );
  }

  // live ranking: final ranks first by rank, then open groups by range
  const groupOf = new Map<string, RpsGroup>();
  for (const g of game.groups) for (const id of g.members) groupOf.set(id, g);
  const rankOf = (p: RpsPlayer) => p.rank ?? groupOf.get(p.participant.id)?.lo ?? 0;
  const rows: StageRow[] = [...game.players]
    .sort((a, b) => rankOf(a) - rankOf(b) || a.seat - b.seat)
    .map((pl) => {
      const id = pl.participant.id;
      const g = groupOf.get(id);
      if (pl.rank !== undefined) {
        const pays = paid.has(id);
        return {
          participant: pl.participant,
          rank: `${pl.rank}등`,
          status: pays ? '당첨' : '확정',
          tone: pays ? 'pay' : 'safe',
        };
      }
      return {
        participant: pl.participant,
        rank: g && g.lo !== g.hi ? `${g.lo}~${g.hi}` : undefined,
        status: g?.held ? '대기' : pl.mark ? MARK_KO[pl.mark] : '',
        tone: duel.has(id) ? 'turn' : 'idle',
        mood: duel.has(id) ? 'sweat' : undefined,
      };
    });

  return (
    <GameShell
      game={meta}
      mood={card ? 'win' : game.finale ? 'final' : 'calm'}
      count={count}
      goText="가위바위보 시작!"
      elapsed={elapsed}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        <>
          {game.finale ? (
            <span className="stage-chip" data-tone="final">
              {extra && !wide ? extra : `결정전 ${extra}`}
            </span>
          ) : (
            game.round > 0 && <span className="stage-chip">{game.round}라운드</span>
          )}
          <span className="stage-chip">확정 {wide ? `${decidedCount} / ${n}명` : `${decidedCount}/${n}`}</span>
        </>
      }
      danger={danger}
    >
      <StageLayout
        phoneHeight="min(128vw, 58dvh)"
        board={
          // the last pair takes the whole width: everybody else's rank is on the field
          game.finale && wide ? undefined : (
            <StageBoard
              rows={rows}
              note={n > 1 && <>이기면 위로, 지면 아래로 · {stakeWord}은 마지막 1대1에서 결정</>}
            />
          )
        }
      >
        <div
          ref={fieldRef}
          className="absolute inset-0"
          data-round={game.round}
          data-phase={game.phase}
          data-finale={game.finale ? '' : undefined}
        >
          <div className="absolute inset-0 isolate">
            <Arena
              game={game}
              tick={tick}
              w={size.w}
              h={size.h}
              su={su}
              wide={wide}
              locked={locked}
              targetWord={targetWord}
              stakeWord={stakeWord}
            />
          </div>
          {call && (
            <div className="rps-word">
              <b key={call.key} className="animate-pop-in" style={{ '--word': call.color } as React.CSSProperties}>
                {call.text}
              </b>
              {call.sub && <span>{call.sub}</span>}
            </div>
          )}
          {card && (
            <StageCard
              at="top"
              tone={target === 1 ? 'win' : 'pay'}
              title={
                <>
                  {target === 1 ? <Crown aria-hidden /> : <Target aria-hidden />}
                  {card.title}
                </>
              }
              sub={card.sub}
            />
          )}
          <p className="sr-only" aria-live="polite">
            {card ? `${card.title}, ${card.sub}` : call && `${call.text} ${call.sub ?? ''}`}
          </p>
          <div
            ref={flashRef}
            className="absolute -inset-[45%] bg-amber-50 opacity-0 pointer-events-none"
            style={{ zIndex: 50 }}
          />
        </div>
      </StageLayout>
    </GameShell>
  );
};
