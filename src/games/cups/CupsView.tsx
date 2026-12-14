import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { Crown, HandCoins, Skull, Sparkles, Ticket, Zap } from 'lucide-react';
import { GameViewProps } from '../../types';
import { MemberCharacter } from '../../components/character/MemberCharacter';
import type { Mood } from '../../data/roster';
import { sound } from '../../utils/sound';
import { prefersReducedMotion } from '../../utils/motion';
import { DangerPill, GameShell, useCountdown, useTimers } from '../shared/GameShell';
import { StageBoard, StageCall, StageCard, StageLayout, type StageRow, type StageTone } from '../stage/Stage';
import { useElementSize, useFastToggle, useGameLoop, useLatest, usePlayers } from '../shared/hooks';
import { Cup, CupKind, CupsEvent, CupsGame, CupsPhase } from './engine';
import { meta } from './meta';
import { cupsSfx } from './sfx';
import { groupWord } from '../../data/betItems';
import { CUP_ASPECT, finalSpots, homeSpots, isTall, pickerSize, stallLayout, type Spot } from './layout';
import { Beam, Burst, contentOf, Counter, CupShell, CupsDefs, UnderCup } from './props';
import './cups.css';

/** 자동 진행: the screen picks for the player after this many seconds (shorter on a crowded table) */
function autoDelay(g: CupsGame) {
  return g.final ? 1.2 : g.cups.length >= 5 ? 0.4 : 0.6;
}
/** Name tag colors of the finalists, in pick order (two for the duel, up to four with several winners) */
const DUEL = [
  'bg-amber-400 text-amber-950',
  'bg-sky-400 text-sky-950',
  'bg-violet-400 text-violet-950',
  'bg-teal-400 text-teal-950',
] as const;
/** 두 잔, 세 잔 … (the final round's cups) */
const CUP_COUNT = ['', '한', '두', '세', '네', '다섯', '여섯'];
const cupsWord = (m: number) => `${CUP_COUNT[m] ?? m} 잔`;
/** The sprite's own box (MemberCharacter `lg`), scaled to the size on the stall */
const SPRITE = 80;
/** From the final's reveal to the call of who pays (ms) */
const CALL_DELAY = 900;

interface Snap {
  round: number;
  phase: CupsPhase | 'ready';
  order: string[];
  turnNo: number;
  current: string;
  cups: Cup[];
  alive: number;
  rank: number;
  kind: CupKind;
  final: boolean;
  /** Decided players: rank and how they left */
  exits: Record<string, { rank: number; kind: CupKind | 'last' }>;
  /** ids that opened a plain cup this round */
  missed: string[];
  lastReveal?: { player: string; cup: number; special: boolean };
  forced: boolean;
  /** Players left at the end (the paying band) */
  lasts: string[];
}

export const CupsView: React.FC<GameViewProps> = ({ participants, targetRank, targetCount, onFinish, onCancel }) => {
  const { count, started } = useCountdown();
  const later = useTimers();
  const { fast, fastRef, toggleFast } = useFastToggle();
  const [auto, setAuto] = useState(false);
  const autoRef = useLatest(auto);
  const startedRef = useLatest(started);
  const onFinishRef = useLatest(onFinish);
  const { byId, nameOf } = usePlayers(participants);
  const [reducedMotion] = useState(prefersReducedMotion);

  const n = participants.length;
  const gameRef = useRef<CupsGame | null>(null);
  if (!gameRef.current) gameRef.current = new CupsGame(participants, targetRank, undefined, targetCount);
  const game = gameRef.current;
  const target = game.targetRank;
  /** 당첨 인원: the final round has one more player and cup than this */
  const band = game.targetCount;
  /** The paying ranks: "6등" for one (as before), "꼴등 2명" for several */
  const bandLabel = band > 1 ? groupWord(target, band, n) : `${target}등`;

  const [snap, setSnap] = useState<Snap>(() => ({
    round: game.round,
    phase: 'ready',
    order: [...game.order],
    turnNo: 0,
    current: '',
    cups: game.cups.map((c) => ({ ...c })),
    alive: n,
    rank: game.roundRank,
    kind: game.roundKind,
    final: game.final,
    exits: {},
    missed: [],
    forced: false,
    lasts: [],
  }));
  const [secs, setSecs] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [lockedIds, setLockedIds] = useState<string[]>([]);
  /** The payer's card is up */
  const [calledOut, setCalledOut] = useState(false);
  const [live, setLive] = useState('');

  const areaRef = useRef<HTMLDivElement>(null);
  const shakeRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const moverRefs = useRef<(HTMLElement | null)[]>([]);
  const glowRefs = useRef<(HTMLElement | null)[]>([]);
  const { w, h } = useElementSize(areaRef, { w: 868, h: 600 });
  const lay = useMemo(
    () => stallLayout(w, h, snap.cups.length, snap.final && n > 1),
    [w, h, snap.cups.length, snap.final, n],
  );
  const { cupW, cupH } = lay;

  const rankLabel = (r: number) => (r === n && n > 1 ? `꼴등(${r}등)` : `${r}등`);

  /** Frame-loop state that lives across renders */
  const loop = useRef({
    lastUi: 0,
    done: false,
    lastSec: -1,
    lastSwap: -1,
    stopDrum: (() => {}) as () => void,
  }).current;

  // Leaving the screen cuts the drumroll and every delayed note
  useEffect(
    () => () => {
      loop.stopDrum();
      cupsSfx.cancel();
    },
    [loop],
  );

  const sync = (extra: Partial<Snap> = {}) =>
    setSnap((s) => ({
      ...s,
      round: game.round,
      phase: game.phase,
      order: [...game.order],
      turnNo: game.turnNo,
      current: game.currentPlayer,
      cups: game.cups.map((c) => ({ ...c })),
      alive: game.alive.length,
      rank: game.roundRank,
      kind: game.roundKind,
      final: game.final,
      ...extra,
    }));

  const impact = (color: 'lime' | 'gold') => {
    const shake = shakeRef.current;
    if (shake && !reducedMotion && color === 'lime') {
      shake.classList.remove('animate-shake');
      void shake.offsetWidth;
      shake.classList.add('animate-shake');
    }
    const flash = flashRef.current;
    if (flash) {
      flash.style.backgroundColor = color === 'lime' ? '#bef264' : '#fde68a';
      flash.animate([{ opacity: reducedMotion ? 0.3 : 0.75 }, { opacity: 0 }], { duration: 550, easing: 'ease-out' });
    }
  };

  /** Confetti flies out of the cup that player opened */
  const burstOrigin = (id: string) => {
    const box = cellRefs.current[game.cups.findIndex((c) => c.openedBy === id)]?.getBoundingClientRect();
    if (!box) return { y: 0.55 };
    return { x: (box.left + box.width / 2) / window.innerWidth, y: (box.top + box.height / 2) / window.innerHeight };
  };

  const handle = (e: CupsEvent) => {
    if (e.type === 'round') {
      loop.lastSwap = -1;
      if (e.final) sound.playDangerSwap();
      setLive(
        e.final
          ? `마지막 ${cupsWord(e.cups)}, ${e.kind === 'safe' ? `황금 컵을 찾으면 ${e.rank}등 통과` : `꽝을 고르면 ${e.rank}등`}`
          : `${e.round}라운드, ${e.kind === 'safe' ? `통과 컵을 찾으면 ${e.rank}등 통과` : `꽝을 고르면 ${e.rank}등 탈락`}`,
      );
      sync({ missed: [], lastReveal: undefined, forced: false });
    } else if (e.type === 'turn') {
      loop.lastSec = -1;
      setLive(`${nameOf(e.player)} 차례, 컵을 고르세요`);
      sync({ forced: false });
    } else if (e.type === 'pick') {
      if (game.final) {
        // the last finalist's cup comes with the last pick; start the drumroll once
        if (e.forced) {
          loop.stopDrum();
          loop.stopDrum = sound.playDrumroll(game.phaseLength / (fastRef.current ? 2 : 1));
          setLive(`${cupsWord(game.cups.length)}을 동시에 엽니다`);
        } else cupsSfx.pop();
      } else cupsSfx.pop();
      sync({ forced: e.forced && !game.final });
    } else if (e.type === 'reveal') {
      if (e.special) {
        if (game.roundKind === 'out') {
          cupsSfx.bust();
          impact('lime');
        } else {
          cupsSfx.golden();
          impact('gold');
        }
      } else if (!game.final) {
        if (game.roundKind === 'out') {
          cupsSfx.safe();
          setLive(`${nameOf(e.player)} 무사`);
        } else {
          cupsSfx.empty();
          setLive(`${nameOf(e.player)} 빈 컵`);
        }
      }
      setSnap((s) => ({
        ...s,
        phase: game.phase,
        cups: game.cups.map((c) => ({ ...c })),
        lastReveal:
          e.special || !s.lastReveal?.special ? { player: e.player, cup: e.cup, special: e.special } : s.lastReveal,
        missed: e.special ? s.missed : [...s.missed, e.player],
      }));
    } else if (e.type === 'exit') {
      loop.stopDrum();
      const exits: Snap['exits'] = { [e.player]: { rank: e.rank, kind: e.kind } };
      const lasts = game.lasts;
      if (lasts.length) {
        lasts.forEach((id, i) => (exits[id] = { rank: game.targetRank + i, kind: 'last' }));
        setLockedIds(lasts);
        later(() => {
          sound.playBusted();
          setCalledOut(true);
        }, CALL_DELAY);
      }
      const decidedLine = lasts.length ? `, ${lasts.map(nameOf).join(', ')} ${bandLabel} 당첨` : '';
      setLive(
        e.kind === 'safe'
          ? `${nameOf(e.player)} ${e.rank}등 통과${decidedLine}`
          : `${nameOf(e.player)} 꽝, ${e.rank}등 탈락${decidedLine}`,
      );
      if (e.kind === 'safe') {
        later(() => {
          try {
            confetti({
              disableForReducedMotion: true,
              particleCount: game.final ? 120 : 40,
              spread: 70,
              origin: burstOrigin(e.player),
              colors: ['#facc15', '#f59e0b', '#fde68a', '#ffffff'],
            });
          } catch {
            // ignore
          }
        }, 120);
      }
      setSnap((s) => ({
        ...s,
        phase: game.phase,
        alive: game.alive.length,
        exits: { ...s.exits, ...exits },
        lasts,
      }));
    } else if (e.type === 'finish') {
      loop.done = true;
      loop.stopDrum();
      if (e.lasts.length) {
        setLockedIds(e.lasts);
        if (n === 1) setCalledOut(true);
        const lastExits = Object.fromEntries(e.lasts.map((id, i) => [id, { rank: e.rank + i, kind: 'last' as const }]));
        setSnap((s) => ({
          ...s,
          phase: 'done',
          current: '',
          lasts: e.lasts,
          exits: { ...s.exits, ...lastExits },
        }));
      } else setSnap((s) => ({ ...s, phase: 'done', current: '' }));
      later(() => onFinishRef.current(game.results()), n > 1 ? 1600 : 2200);
    }
  };

  /** Shuffle swaps, and the trembling final cups during the drumroll */
  const drawMovers = (ts: number) => {
    const movers = moverRefs.current;
    const reset = (m: HTMLElement) => {
      if (m.style.transform) {
        m.style.transform = '';
        m.style.zIndex = '';
      }
    };
    const scene = sceneRef.current;
    if (scene && !reducedMotion) {
      // in over the drumroll, held while the cups are up
      const inFinal = game.final && n > 1;
      const p = !inFinal ? 0 : game.phase === 'lift' ? game.phaseT : game.lasts.length ? 1 : 0;
      const zoom = p ? `scale(${1 + 0.09 * p * p})` : '';
      if (scene.style.transform !== zoom) scene.style.transform = zoom;
    }
    if (game.phase === 'lift' && game.final && startedRef.current && !reducedMotion) {
      const p = game.phaseT;
      const amp = (1 + p * p * 5) * (h / 600);
      const t = ts / 1000;
      movers.forEach((m, i) => {
        if (!m) return;
        const ph = i * 1.7;
        const dx = Math.sin(t * 38 + ph) * amp;
        const rot = Math.sin(t * 31 + ph) * amp * 0.6;
        const up = -p * p * 14 * (h / 600);
        const glow = glowRefs.current[i];
        if (glow) glow.style.opacity = String(p * (0.75 + 0.25 * Math.sin(t * 20 + ph)));
        m.style.transform = `translate3d(${dx}px, ${up}px, 0) rotate(${rot}deg)`;
      });
      return;
    }
    const active = game.phase === 'shuffle' && startedRef.current && !reducedMotion;
    if (!active) {
      for (const m of movers) if (m) reset(m);
      return;
    }
    const swaps = game.swaps;
    const tt = game.phaseT * swaps.length;
    const k = Math.min(swaps.length - 1, Math.floor(tt));
    const u = tt - k;
    if (k !== loop.lastSwap) {
      loop.lastSwap = k;
      cupsSfx.swish(k);
    }
    const [a, b] = swaps[k] ?? [0, 0];
    const ca = cellRefs.current[a];
    const cb = cellRefs.current[b];
    movers.forEach((m, i) => {
      if (!m) return;
      if ((i !== a && i !== b) || !ca || !cb) return reset(m);
      const from = i === a ? ca : cb;
      const to = i === a ? cb : ca;
      const dx = to.offsetLeft - from.offsetLeft;
      const dy = to.offsetTop - from.offsetTop;
      // one cup sweeps past in front, the other behind it, both leaning into the move
      const front = i === a;
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const s = Math.sin(Math.PI * u);
      const arc = s * from.offsetHeight * (front ? 0.2 : -0.22);
      const lean = Math.sign(dx) * s * 13;
      m.style.transform = `translate3d(${dx * e}px, ${dy * e + arc}px, 0) rotate(${lean}deg) scale(${1 + s * (front ? 0.14 : -0.14)})`;
      m.style.zIndex = front ? '3' : '-1';
    });
  };

  useGameLoop((dt, ts) => {
    const speed = fastRef.current ? 2 : 1;
    if (startedRef.current && !loop.done) {
      if (autoRef.current && game.phase === 'turn' && game.turnElapsed >= autoDelay(game)) game.autoPick();
      // 2배속 speeds up the show, not the time a person has to pick a cup
      for (const e of game.update(game.phase === 'turn' ? dt : dt * speed)) handle(e);
      if (game.phase === 'turn') {
        const limit = autoRef.current ? autoDelay(game) : game.turnTime;
        const share = Math.max(0, 1 - game.turnElapsed / limit);
        if (barRef.current) barRef.current.style.transform = `scaleX(${share})`;
        const sec = Math.ceil(Math.max(0, limit - game.turnElapsed));
        if (sec !== loop.lastSec) {
          loop.lastSec = sec;
          setSecs(sec);
          if (!autoRef.current && sec > 0 && sec <= 2) cupsSfx.tick(sec === 1);
        }
      }
      if (ts - loop.lastUi > 100 || loop.done) {
        loop.lastUi = ts;
        setElapsed(game.elapsed);
      }
    }
    drawMovers(ts);
  }, true);

  // ---- input ----
  const tryPick = (i: number) => {
    if (!startedRef.current || game.phase !== 'turn') return;
    game.pick(game.currentPlayer, i);
  };

  // Left / right step over the opened cups; past the last open cup the key is left alone, so it (and up / down) moves
  // on to the HUD buttons (the TV's spatial navigation, Tab on a keyboard)
  const onGridKey = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(ev.key)) return;
    const cells = cellRefs.current;
    const open = snap.cups.filter((c) => !c.opened).map((c) => c.index);
    const at = cells.findIndex((c) => c === document.activeElement);
    let next: number | undefined;
    if (ev.key === 'Home') next = open[0];
    else if (ev.key === 'End') next = open[open.length - 1];
    else if (ev.key === 'ArrowRight') next = open.find((i) => i > at);
    else next = [...open].reverse().find((i) => i < at);
    if (next === undefined) return;
    ev.preventDefault();
    cells[next]?.focus();
  };

  // The remote's focus goes to the cups when a turn comes, unless the players took it to another control (2배속,
  // 경기 중단) or a dialog; it never stays on a cup that went away (fewer cups each round)
  const gridRef = useRef<HTMLDivElement>(null);
  const pickable = started && snap.phase === 'turn' && !snap.forced;
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const now = document.activeElement as HTMLElement | null;
    const lost = !now || now === document.body;
    const inGrid = !!now && grid.contains(now);
    const elsewhere =
      !lost && !inGrid && (now.matches('button, a[href], input, select, textarea') || !!now.closest('[role="dialog"]'));
    if (elsewhere) return;
    const cells = cellRefs.current;
    const open = snap.cups.filter((c) => !c.opened).map((c) => c.index);
    const onOpenCup = inGrid && open.some((i) => cells[i] === now);
    if (pickable ? onOpenCup : !lost) return;
    cells[open[0] ?? 0]?.focus({ preventScroll: true });
  }, [pickable, snap.turnNo, snap.round, snap.cups]);

  // ---- derived UI ----
  const pOf = (id: string) => byId.get(id);
  const decided = Object.values(snap.exits).filter((x) => x.kind !== 'last').length;
  const roundsLeft = Math.max(0, game.totalRounds - decided);
  const reveal = snap.lastReveal;
  const found = !!reveal?.special;
  const showing = snap.phase === 'reveal' || snap.phase === 'done';
  const isSafe = snap.kind === 'safe';
  const finalOn = started && snap.final && n >= 2;
  const locked = lockedIds.length > 0;

  let danger: React.ReactNode = null;
  if (locked) {
    danger = <DangerPill locked label={`${bandLabel} 당첨:`} name={lockedIds.map(nameOf).join(', ')} />;
  } else if (finalOn) {
    danger = (
      <DangerPill
        locked={false}
        pulse
        label={band > 1 ? `마지막 ${snap.order.length}명 중` : `${bandLabel} 결정전:`}
        name={band > 1 ? `${band}명 당첨` : snap.order.map(nameOf).join(' vs ')}
      />
    );
  } else if (n > 1 && roundsLeft > 0) {
    danger = (
      <div className="stage-chip">
        {bandLabel} 결정까지 {roundsLeft}판
      </div>
    );
  }

  const m = snap.cups.length;
  const cur = snap.current;
  const inTurn = started && snap.phase === 'turn';
  /** At the counter's middle: whoever is up first while the cups move, then picks, opens, or has just opened a cup */
  const pickerId = n < 2 ? (participants[0]?.id ?? '') : finalOn ? '' : showing && reveal ? reveal.player : cur;
  const opened = new Map(snap.cups.filter((c) => c.openedBy).map((c) => [c.openedBy!, c.index]));

  // ---- where everyone stands ----
  const spots = useMemo(() => {
    const at = new Map<string, Spot & { z: number; back?: boolean }>();
    const { spots: home } = homeSpots(w, h, n);
    if (finalOn) {
      const rest = game.players.map((p) => p.participant.id).filter((id) => !snap.order.includes(id));
      const { front, back } = finalSpots(w, h, snap.order.length, rest.length);
      snap.order.forEach((id, i) => at.set(id, { ...front[i], z: 10 }));
      rest.forEach((id, i) => at.set(id, { ...back[i], z: Math.round((back[i].y / h) * 10), back: true }));
      return at;
    }
    game.players.forEach((p, i) => at.set(p.participant.id, { ...home[i], z: Math.round((home[i].y / h) * 10) }));
    return at;
  }, [w, h, n, finalOn, snap.order, game]);

  const size = pickerSize(w, h);
  const spotOf = (id: string): Spot & { z: number; back?: boolean } => {
    const spot = spots.get(id)!;
    const cup = opened.get(id);
    // the final: everyone steps up behind their own cup for the reveal
    if (finalOn && cup !== undefined && !spot.back && snap.phase !== 'turn') return { ...spot, x: lay.cups[cup].x };
    if (id !== pickerId) return spot;
    // the one picking leans over to the cup they chose
    const lean = cup !== undefined ? (lay.cups[cup].x - w / 2) * 0.62 : 0;
    return { x: w / 2 + lean, y: lay.backY + size * 0.2, size, z: 20 };
  };

  const moodOf = (id: string): Mood => {
    const ex = snap.exits[id];
    if (ex?.kind === 'last') return 'sweat';
    if (found && showing && reveal?.player === id) return isSafe ? 'happy' : 'shock';
    if (ex) return ex.kind === 'safe' ? 'happy' : 'dizzy';
    if (finalOn) return snap.phase === 'lift' ? 'shock' : inTurn && id === cur ? 'sweat' : 'normal';
    if (id === pickerId) {
      if (snap.phase === 'turn') return 'sweat';
      if (snap.phase === 'lift') return 'shock';
      if (!showing) return 'normal';
      return isSafe ? 'dizzy' : 'happy';
    }
    return found && showing ? 'shock' : 'normal';
  };

  // ---- words ----
  const mission = isSafe
    ? { name: '통과 컵', goal: `찾으면 ${snap.rank}등 통과`, title: '이번 판은 통과 컵을 찾으세요' }
    : { name: '꽝 컵', goal: `고르면 ${snap.rank}등 탈락`, title: '이번 판은 꽝을 피하세요' };
  const missionIcon = isSafe ? <Ticket aria-hidden /> : <Skull aria-hidden />;
  const finalCaption =
    band > 1
      ? isSafe
        ? `황금 컵을 찾은 한 명만 ${snap.rank}등 통과 · 못 찾은 ${band}명 당첨`
        : `꽝을 고른 한 명만 ${snap.rank}등 · 피한 ${band}명 당첨`
      : isSafe
        ? `황금 컵을 찾으면 ${snap.rank}등 통과 · 남으면 ${rankLabel(target)}`
        : `꽝을 고르면 ${snap.rank}등 · 피하면 ${target}등`;

  const finalIntro = finalOn && snap.phase === 'shuffle';
  /** The line over the players: whose turn it is, what came out */
  const call = ((): { id: string; tone: StageTone | 'final'; icon?: React.ReactNode; text: string } | null => {
    if (n < 2 || finalIntro) return null;
    if (!started || snap.phase === 'shuffle')
      return { id: `m${snap.round}`, tone: 'final', icon: missionIcon, text: mission.title };
    if (showing && reveal) {
      const name = nameOf(reveal.player);
      if (found)
        return isSafe
          ? { id: `f${snap.round}`, tone: 'safe', icon: missionIcon, text: `${name} 황금 컵! ${snap.rank}등 통과` }
          : { id: `f${snap.round}`, tone: 'out', icon: missionIcon, text: `${name} 꽝! ${snap.rank}등 탈락` };
      return { id: `r${snap.round}-${snap.turnNo}`, tone: 'idle', text: isSafe ? `${name} 빈 컵` : `${name} 무사` };
    }
    if (snap.phase === 'lift')
      return finalOn
        ? { id: 'lift', tone: 'final', text: `${cupsWord(m)}을 동시에 엽니다…` }
        : {
            id: `l${snap.round}-${snap.turnNo}`,
            tone: 'turn',
            text: snap.forced ? `남은 컵이 하나뿐, ${mission.name} 확정` : `${nameOf(cur)}, 두근두근…`,
          };
    if (!cur) return null;
    // The one before the last finalist hears who gets the cup left over
    const lastPicker = finalOn && snap.turnNo === snap.order.length - 2 ? snap.order.at(-1) : undefined;
    return {
      id: `t${snap.round}-${snap.turnNo}`,
      tone: 'turn',
      text: `${nameOf(cur)}, 컵을 고르세요${lastPicker ? ` · 남은 컵은 ${nameOf(lastPicker)}` : ''}`,
    };
  })();

  // live ranking: alive first (seat order), then decided (best rank first)
  const rows = [...game.players].sort((a, b) => {
    const ra = snap.exits[a.participant.id]?.rank ?? 0;
    const rb = snap.exits[b.participant.id]?.rank ?? 0;
    if (!ra && !rb) return a.seat - b.seat;
    if (!ra) return -1;
    if (!rb) return 1;
    return ra - rb;
  });
  const boardRows: StageRow[] = rows.map(({ participant }) => {
    const id = participant.id;
    const ex = snap.exits[id];
    const turnNo = snap.order.indexOf(id);
    let tone: StageTone = 'idle';
    let status = started && turnNo >= 0 ? `${turnNo + 1}번째` : '대기';
    if (lockedIds.includes(id)) {
      tone = 'pay';
      status = '당첨';
    } else if (ex) {
      tone = ex.kind === 'safe' ? 'safe' : ex.kind === 'out' ? 'out' : 'idle';
      status = ex.kind === 'safe' ? '통과' : ex.kind === 'out' ? '탈락' : '대기';
    } else if (finalOn ? inTurn && id === cur : id === pickerId && !snap.missed.includes(id)) {
      tone = 'turn';
      status = '차례';
    } else if (finalOn && opened.has(id)) status = '선택 완료';
    else if (snap.missed.includes(id)) status = isSafe ? '빈 컵' : '무사';
    return { participant, rank: ex && `${ex.rank}등`, status, tone };
  });

  // ---- pieces ----
  const tall = isTall(w, h);
  const glide = reducedMotion ? '' : 'transition-transform duration-500 ease-out';
  /** Names under the crowd only where they fit; the standings carry them all */
  const crowdNames = homeSpots(w, h, n).rows === 1;

  const renderPlayer = (id: string) => {
    const p = pOf(id)!;
    const s = spotOf(id);
    const ex = snap.exits[id];
    const finder = found && showing && reveal?.player === id;
    return (
      <div
        key={id}
        className={`absolute left-0 top-0 w-0 h-0 ${glide}`}
        style={{ transform: `translate(${s.x}px, ${s.y}px)`, zIndex: s.z, opacity: s.back ? 0.75 : 1 }}
      >
        <div
          className={`absolute left-0 top-0 ${glide} ${ex?.kind === 'out' && !finder ? 'grayscale' : ''}`}
          style={
            {
              // the sprite's `w-20` follows the stage's rebased spacing; here it stays SPRITE px
              '--spacing': '4px',
              width: SPRITE,
              height: SPRITE,
              transformOrigin: '0 0',
              transform: `translate(${-s.size / 2}px, ${-s.size}px) scale(${s.size / SPRITE})`,
            } as React.CSSProperties
          }
        >
          <MemberCharacter
            participant={p}
            size="lg"
            isWinner={finder && isSafe}
            isRunning={(inTurn && id === cur) || (snap.phase === 'lift' && (finalOn ? !s.back : id === pickerId))}
            mood={moodOf(id)}
            showDust={false}
            showCatchphrase={false}
          />
        </div>
      </div>
    );
  };

  const renderTag = (id: string) => {
    const s = spotOf(id);
    const duel = finalOn ? snap.order.indexOf(id) : -1;
    const big = duel >= 0 || id === pickerId;
    if (!big && (!crowdNames || finalOn)) return null;
    if (!big && pickerId && Math.abs(s.x - spotOf(pickerId).x) < size * 0.42) return null;
    const ex = snap.exits[id];
    let status = '';
    // a row of three or four has room for the names alone; the standings say the rest
    if (duel >= 0 && snap.order.length > 2) status = '';
    else if (duel >= 0 && !ex)
      status = opened.has(id)
        ? '선택 완료'
        : inTurn && id === cur
          ? '선택 중'
          : duel === 0
            ? '먼저 선택'
            : duel === snap.order.length - 1
              ? '남은 컵'
              : `${duel + 1}번째 선택`;
    else if (duel >= 0)
      status = ex.kind === 'last' ? '당첨' : ex.kind === 'safe' ? `${ex.rank}등 통과` : `${ex.rank}등 꽝`;
    const paint =
      ex?.kind === 'last'
        ? 'bg-rose-600 text-white'
        : ex?.kind === 'safe'
          ? 'bg-emerald-600 text-white'
          : duel >= 0
            ? DUEL[duel % DUEL.length]
            : id === pickerId
              ? 'bg-amber-400 text-amber-950'
              : 'bg-slate-950/85 text-white';
    return (
      <div
        key={id}
        className={`absolute left-0 top-0 w-0 h-0 ${glide}`}
        style={{ transform: `translate(${s.x}px, ${lay.backY}px)`, zIndex: big ? 2 : 1 }}
      >
        <span
          className={`absolute left-0 bottom-0 -translate-x-1/2 flex items-baseline gap-1.5 whitespace-nowrap rounded-lg font-black leading-tight ${
            big ? 'px-2.5 py-0.5 text-base sm:text-xl' : 'px-1.5 text-xs sm:text-sm'
          } ${paint}`}
          style={duel >= 0 ? { maxWidth: (w / snap.order.length) * 0.98 } : undefined}
        >
          <span className="truncate">{nameOf(id)}</span>
          {status && <span className="text-xs sm:text-sm font-extrabold">{status}</span>}
        </span>
      </div>
    );
  };

  const renderCup = (c: Cup, i: number) => {
    const spot = lay.cups[i];
    const canPick = pickable && !c.opened;
    const opener = c.openedBy ?? '';
    const duelIdx = finalOn ? snap.order.indexOf(opener) : -1;
    // A final-round cup stays down once picked until every finalist has one
    const state =
      c.special === undefined
        ? finalOn && snap.phase !== 'lift'
          ? '선택'
          : '여는 중'
        : c.special
          ? isSafe
            ? '통과 컵'
            : '꽝'
          : isSafe
            ? '빈 컵'
            : '무사';
    const label = c.opened ? `${i + 1}번 컵, ${nameOf(opener)} ${state}` : `${i + 1}번 컵`;
    const revealed = c.opened && c.special !== undefined;
    /** Being lifted or just lifted; afterwards the cup is set down upside up behind its place */
    const fresh = (!finalOn && reveal?.cup === i && snap.phase === 'reveal') || !revealed;
    const dir = spot.x < w / 2 - 1 ? -1 : 1;
    let pose = '';
    if (revealed && fresh) pose = `translate(${dir * (m > 4 ? 26 : 46)}%, -70%) rotate(${dir * 30}deg)`;
    else if (revealed) pose = `translate(${finalOn ? dir * 44 : 20}%, -17%) rotate(188deg) scale(0.56)`;
    else if (c.opened && !finalOn) pose = `translate(${dir * 6}%, -16%) rotate(${dir * 9}deg)`;
    return (
      <button
        key={i}
        ref={(el) => {
          cellRefs.current[i] = el;
        }}
        type="button"
        aria-label={label}
        aria-disabled={!canPick}
        onClick={() => canPick && tryPick(i)}
        className={`cups-cell group absolute rounded-2xl outline-none focus-visible:ring-4 focus-visible:ring-white ${
          canPick ? 'cursor-pointer' : 'cursor-default'
        }`}
        style={{ left: spot.x - cupW * 0.54, top: spot.y - cupH * 0.98, width: cupW * 1.08, height: cupH * 1.06 }}
      >
        {revealed && (
          <span
            className={`absolute z-[1] left-[4%] right-[4%] bottom-0 ${c.special ? 'animate-pop-in' : ''} ${
              fresh || finalOn || c.special ? '' : 'opacity-70'
            }`}
            style={{ height: cupW * 1.1 }}
          >
            <UnderCup content={contentOf(!!c.special, snap.kind)} />
          </span>
        )}
        <span
          ref={(el) => {
            moverRefs.current[i] = el;
          }}
          className="absolute block"
          style={{ left: cupW * 0.04, bottom: cupH * 0.02, width: cupW, height: cupH }}
        >
          {/* shadow on the counter, and the light leaking out before the final's cups open */}
          {!revealed && (
            <span
              className="absolute rounded-[50%] bg-[#2a1005]/50"
              style={{ left: '2%', right: '-12%', bottom: '-6%', height: '22%' }}
            />
          )}
          {finalOn && !revealed && (
            <span
              ref={(el) => {
                glowRefs.current[i] = el;
              }}
              className="absolute rounded-[50%] "
              style={{
                left: '-26%',
                right: '-26%',
                bottom: '-18%',
                height: '46%',
                opacity: 0,
                background: 'radial-gradient(closest-side, #fff3c4 45%, #ffd25e 68%, #ffd25e00)',
              }}
            />
          )}
          <span
            className={`absolute inset-0 block transition-transform ease-out motion-reduce:transition-none ${
              finalOn && revealed ? 'cups-off' : 'duration-300'
            } ${canPick ? 'group-hover:-translate-y-2 group-active:translate-y-0' : ''}`}
            style={pose ? ({ transform: pose, '--dir': dir } as React.CSSProperties) : undefined}
          >
            <CupShell
              upright={revealed && !fresh}
              badge={snap.phase === 'shuffle' || !started ? '?' : String(i + 1)}
              open={revealed}
            />
          </span>
        </span>
        {c.opened && (!revealed || finalOn || !fresh) && (
          <span
            className={`absolute left-1/2 -translate-x-1/2 max-w-[125%] truncate rounded-md px-1.5 text-xs font-black leading-tight whitespace-nowrap ${
              duelIdx >= 0 ? DUEL[duelIdx % DUEL.length] : 'bg-slate-950/85 text-white'
            }`}
            style={{ bottom: lay.rows > 1 ? 0 : -cupH * 0.07 }}
          >
            {nameOf(opener)}
          </span>
        )}
      </button>
    );
  };

  const special = found && showing && reveal ? lay.cups[reveal.cup] : undefined;
  const light = isSafe ? 'gold' : 'lime';
  // the stamp beside the finder's head, on the side with room for it
  const finderX = special && reveal ? spotOf(reveal.player).x : 0;
  const stampX = finderX + size * (finderX > w * 0.56 ? -0.66 : 0.66);

  return (
    <GameShell
      game={meta}
      mood={locked ? 'win' : finalOn ? 'final' : 'calm'}
      count={count}
      goText={n > 1 ? (game.roundKind === 'safe' ? '통과 컵을 찾으세요!' : '꽝을 피하세요!') : '컵을 고르세요!'}
      elapsed={elapsed}
      remaining={{ left: snap.alive, total: n }}
      fast={fast}
      onToggleFast={toggleFast}
      onCancel={onCancel}
      status={
        <button
          type="button"
          onClick={() => setAuto((a) => !a)}
          aria-pressed={auto}
          aria-label="자동 진행"
          title="차례마다 기다리지 않고 바로 무작위로 고릅니다"
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
        >
          <Zap className="w-3.5 h-3.5" aria-hidden />
          <span className="hidden sm:inline">자동 진행</span>
          <span className="sm:hidden">자동</span>
        </button>
      }
      danger={danger}
    >
      <StageLayout phoneHeight="min(118vw, 56dvh)" board={<StageBoard rows={boardRows} />}>
        <div ref={shakeRef} className="absolute inset-0">
          <div ref={areaRef} className="absolute inset-0">
            <CupsDefs />
            {/* the camera closes in on the final's cups during the drumroll */}
            <div ref={sceneRef} className="absolute inset-0" style={{ transformOrigin: '50% 70%' }}>
              <div className="absolute inset-0 isolate pointer-events-none" aria-hidden>
                {special && (
                  <div className="absolute" style={{ left: special.x, top: lay.backY }}>
                    <Beam key={`beam-${snap.round}`} w={cupW * 0.9} h={h * 0.62} light={light} />
                  </div>
                )}
                {game.players.map((p) => renderPlayer(p.participant.id))}
              </div>
              <Counter w={w} h={h} backY={lay.backY} frontY={lay.frontY} />
              {/* the final leaves light only around the cups */}
              <div
                className="absolute pointer-events-none transition-opacity duration-700"
                style={{
                  left: -w * 0.14,
                  width: w * 1.64,
                  top: lay.backY - h * 0.012,
                  height: h * 1.2,
                  opacity: finalOn && !locked ? 1 : 0,
                  background: `radial-gradient(ellipse ${w * 0.5}px ${h * 0.46}px at ${w * 0.64}px ${h * 0.24}px, transparent 45%, rgba(8, 4, 18, 0.82) 100%)`,
                }}
                aria-hidden
              />

              {/* time left to pick */}
              <div
                role="timer"
                aria-label={auto ? '자동 선택 중' : `자동 선택까지 ${secs}초`}
                className="absolute rounded-full overflow-hidden bg-slate-950/80 border-2 border-slate-950/80"
                style={{
                  left: (w - lay.barW) / 2,
                  width: lay.barW,
                  top: lay.backY + h * 0.022,
                  height: Math.max(12, h * 0.03),
                  visibility: inTurn && !snap.forced ? 'visible' : 'hidden',
                }}
              >
                <div
                  ref={barRef}
                  className={`h-full w-full origin-left rounded-full ${secs <= 1 && !auto ? 'bg-rose-500' : 'bg-amber-400'}`}
                />
              </div>

              {special && (
                // clipped at the counter's back edge, so the light never washes out a face
                <div
                  className="absolute overflow-hidden pointer-events-none"
                  style={{ left: -w * 0.14, width: w * 1.64, top: lay.backY, height: h * 1.2 }}
                  aria-hidden
                >
                  <div
                    className="absolute"
                    style={{ left: special.x + w * 0.14, top: special.y - cupH * 0.4 - lay.backY }}
                  >
                    <Burst key={`burst-${snap.round}`} size={cupW * 4.4} light={light} />
                  </div>
                </div>
              )}

              <div className="absolute inset-0 pointer-events-none">
                {game.players.map((p) => renderTag(p.participant.id))}
              </div>

              <div
                ref={gridRef}
                role="group"
                aria-label="컵"
                onKeyDown={onGridKey}
                data-cups-idle={pickable ? undefined : ''}
                className="absolute inset-0 isolate"
              >
                {snap.cups.map(renderCup)}
              </div>

              {special && !finalOn && (
                <div
                  className="absolute pointer-events-none"
                  style={{
                    left: stampX,
                    top: lay.backY - size * 0.5,
                    transform: 'translate(-50%, -50%) rotate(-8deg)',
                  }}
                  aria-hidden
                >
                  <div
                    key={`stamp-${snap.round}`}
                    className={`animate-pop-in px-4 py-1 rounded-2xl text-4xl sm:text-5xl font-black whitespace-nowrap border-4 border-white ${
                      isSafe ? 'bg-amber-400 text-amber-950' : 'bg-lime-600 text-white'
                    }`}
                  >
                    {isSafe ? '통과!' : '꽝!'}
                  </div>
                </div>
              )}
            </div>

            <div ref={flashRef} className="absolute -inset-[45%] opacity-0 pointer-events-none z-30" />

            {call && n > 1 && (
              <StageCall id={call.id} tone={call.tone}>
                {call.icon}
                {call.text}
              </StageCall>
            )}
            {finalIntro && (
              <StageCard
                at="top"
                title={
                  <>
                    <Sparkles aria-hidden />
                    마지막 {cupsWord(m)}!
                    <Sparkles aria-hidden />
                  </>
                }
                // on a phone two more lines would cover the finalists: the line at the bottom says it
                sub={tall ? undefined : finalCaption}
              />
            )}
            {n > 1 && !(finalIntro && !tall) && !locked && (
              <StageCall id={finalOn ? 'final' : `g${snap.round}`} at="bottom">
                <span className="max-sm:text-[13px] whitespace-normal text-center leading-tight break-keep">
                  {finalOn ? finalCaption : `컵 ${m}개 중 ${mission.name} 1개 · ${mission.goal}`}
                </span>
              </StageCall>
            )}
            {calledOut && (
              <StageCard
                at="bottom"
                tone={n > 1 ? 'pay' : 'win'}
                title={
                  <>
                    {n > 1 ? <HandCoins aria-hidden /> : <Crown aria-hidden />}
                    <span className={`break-keep ${band > 1 ? 'text-[0.72em]' : 'max-sm:text-[0.8em]'}`}>
                      {snap.lasts.map(nameOf).join(' · ')}{' '}
                      {n > 1 ? `${band > 1 ? bandLabel : rankLabel(target)} 당첨` : '1등'}
                    </span>
                  </>
                }
                sub={n > 1 ? undefined : '혼자라 컵 없이 1등입니다'}
              />
            )}
          </div>
        </div>
      </StageLayout>
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
    </GameShell>
  );
};
