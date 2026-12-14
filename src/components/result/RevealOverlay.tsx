import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { BetItem, GameResult } from '../../types';
import { CharacterSprite } from '../character/MemberCharacter';
import { colorOf, Mood } from '../../data/roster';
import { sound } from '../../utils/sound';
import { isTv } from '../../utils/tv';
import { resultTitle, revealLead, shareLine } from '../../data/betItems';

interface RevealOverlayProps {
  results: GameResult[];
  /** Who pays, best rank first: one, or 2~3 next to each other in `results` (revealed together) */
  targets: GameResult[];
  /** e.g. "10명 중 꼴등", "6명 중 꼴등 2명" */
  headline: string;
  item: BetItem;
  onDone: () => void;
}

/*
 * Timeline (ms). Each step moves the ring one seat and takes its own delay, so the ring glides and slows down.
 * After the steps the ring looks stopped on the seat before the target, then creeps one more seat onto it.
 */
const STEPS = [80, 80, 80, 85, 90, 95, 105, 115, 130, 145, 165, 190, 220, 260, 310, 370, 450, 560, 700];
/** Cover fades in before the ring starts */
const START_MS = 350;
/** Looks stopped on the seat before the target */
const DECOY_HOLD_MS = 1000;
/** ...then slides one more seat, slowly */
const CREEP_MS = 800;
/** Reveal -> 결과 보기 shows up */
const READY_MS = 1200;
/** 결과 보기 fills up for this long, then the result screen opens on its own */
const AUTO_MS = 2000;
const SPIN_MS = STEPS.reduce((sum, d) => sum + d, 0);
const REVEAL_AT = START_MS + SPIN_MS + DECOY_HOLD_MS + CREEP_MS;

/*
 * Geometry in units of `--u`: the layout is drawn on a 640×768 box (the ring and the hero column fit it), scaled to
 * the screen's limiting side; on the TV to 90% of it, so the box stays out of the 5% safe area on every side.
 * 1280×720 TV: 0.84px; 390×844 phone: 0.61px.
 */
const R = 238;
const TRACK_R = 245;
const WHEEL_W = 640;
const WHEEL_H = 665;
/** Ring centre inside the wheel box (pointer tip at the top edge) */
const CX = 320;
const CY = 352;
/** Seats beyond this many shrink so neighbours don't overlap */
const FULL_SEATS = 12;
/** Several winners: radius of the bracket over the seats under it (clear of the top seat's sprite) */
const BRACKET_R = 326;
/** Revealed character, its name size and the column it sits in, by winner count */
const HERO: Record<number, { sprite: number; name: number; col: number; gap: number }> = {
  1: { sprite: 410, name: 124, col: 410, gap: 0 },
  2: { sprite: 290, name: 92, col: 300, gap: 40 },
  3: { sprite: 200, name: 72, col: 200, gap: 16 },
};

const u = (n: number) => `calc(var(--u) * ${+n.toFixed(2)})`;

const lin = (x: number) => x;
const easeOut = (x: number) => 1 - (1 - x) * (1 - x);
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x));

const mod = (a: number, n: number) => ((a % n) + n) % n;

type Phase = 'spin' | 'landed' | 'ready';

/**
 * Full-screen reveal of who pays: the members sit on a ring that glides under a pointer at 12 o'clock and slows down,
 * looks stopped on the one before the target (shock face), creeps onto the target, then a flash and the target grows
 * to the centre with its name. Several winners are revealed together: the pointer is a bracket as wide as their seats,
 * it stops one seat early the same way, and they grow side by side. 결과 보기 fills up for 2 s and opens the result
 * screen.
 * A press on the screen, Enter or Space (the remote's OK) skips it any time; it holds the focus meanwhile, so the
 * arrows don't wander to the buttons under it.
 */
export const RevealOverlay: React.FC<RevealOverlayProps> = ({ results, targets, headline, item, onDone }) => {
  const n = Math.max(results.length, 1);
  const k = Math.max(1, Math.min(targets.length, n));
  const target = targets[0];
  const targetKey = targets.map((t) => t.participant.id).join();
  const tIdx = Math.max(
    0,
    results.findIndex((r) => r.participant.id === target.participant.id),
  );
  // The target reaches the pointer after every step plus the creep
  const startSeat = tIdx - (STEPS.length + 1);

  const [phase, setPhase] = useState<Phase>('spin');
  const [hot, setHot] = useState<number>(mod(startSeat, n));
  const [decoy, setDecoy] = useState<{ idx: number; mood: Mood } | null>(null);

  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const doneRef = useRef(false);
  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDoneRef.current();
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const rootRef = useRef<HTMLDivElement>(null);
  const goRef = useRef<HTMLButtonElement>(null);
  const seatRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Seats move along the circle (the ring itself does not rotate), so the characters stay upright. Seat `offset` and
  // the k-1 after it sit under the pointer, centred on 12 o'clock.
  const place = (offset: number) => {
    const step = 360 / n;
    seatRefs.current.forEach((el, i) => {
      if (!el) return;
      const a = (((i - offset - (k - 1) / 2) * step - 90) * Math.PI) / 180;
      el.style.transform = `translate(${u(R * Math.cos(a))}, ${u(R * Math.sin(a))})`;
    });
  };
  const placeRef = useRef(place);
  placeRef.current = place;

  useLayoutEffect(() => {
    placeRef.current(startSeat);
  }, [startSeat, k]);

  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) finishRef.current();
      } else if (e.key.startsWith('Arrow') || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    const stopBuildUp = sound.playHeartbeatReveal(REVEAL_AT / 1000);

    // Smooth seat motion between step targets: linear while fast, eased when slow
    let pos = startSeat;
    let from = pos;
    let to = pos;
    let segStart = 0;
    let segDur = 1;
    let ease = lin;
    let raf = 0;
    const moveTo = (seat: number, dur: number, e: (x: number) => number) => {
      from = pos;
      to = seat;
      segStart = performance.now();
      segDur = dur;
      ease = e;
    };
    let t = START_MS;
    let seat = startSeat;
    STEPS.forEach((d) => {
      const next = seat + 1;
      at(t, () => moveTo(next, d, d < 200 ? lin : easeOut));
      t += d;
      seat = next;
    });
    const decoyIdx = mod(seat, n);
    const last = seat + 1;
    let creeping = false;

    // The spotlight follows the seat nearest the pointer, from the same frame that places the seats, so the name in
    // the middle never runs ahead of or behind the ring when timers fire late
    let lit = Math.round(startSeat);
    const frame = (now: number) => {
      const x = Math.min(1, (now - segStart) / segDur);
      pos = from + (to - from) * ease(x);
      placeRef.current(pos);
      const near = Math.round(pos);
      if (near !== lit) {
        lit = near;
        setHot(mod(near, n));
        sound.playTick();
        // The one that looked like the payer is let off
        if (creeping && near === last) setDecoy({ idx: decoyIdx, mood: 'happy' });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    at(t, () => setDecoy({ idx: decoyIdx, mood: 'shock' }));
    t += DECOY_HOLD_MS;
    at(t, () => {
      creeping = true;
      moveTo(last, CREEP_MS, easeInOut);
    });
    at(REVEAL_AT, () => {
      cancelAnimationFrame(raf);
      setPhase('landed');
      sound.playReveal();
    });
    at(REVEAL_AT + 300, () => {
      const colors = ['#F43F5E', '#F59E0B', '#EC4899', '#FDE68A', ...targets.map((t) => colorOf(t.participant).solid)];
      const base = { disableForReducedMotion: true, colors, scalar: 1.4 };
      try {
        confetti({ ...base, particleCount: 160, spread: 100, startVelocity: 55, origin: { y: 0.5 } });
        confetti({ ...base, particleCount: 90, angle: 60, spread: 70, startVelocity: 70, origin: { x: 0, y: 0.95 } });
        confetti({ ...base, particleCount: 90, angle: 120, spread: 70, startVelocity: 70, origin: { x: 1, y: 0.95 } });
      } catch {
        // Ignore if the confetti canvas is blocked
      }
    });
    at(REVEAL_AT + READY_MS, () => setPhase('ready'));
    at(REVEAL_AT + READY_MS + AUTO_MS, () => finishRef.current());

    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      stopBuildUp();
    };
    // The same winners in a new array (a parent re-render) must not restart the show
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, targetKey, n, startSeat]);

  useEffect(() => {
    if (phase === 'ready') goRef.current?.focus({ preventScroll: true });
  }, [phase]);

  const landed = phase !== 'spin';
  const arc = (2 * Math.PI * R) / n;
  const seatW = Math.min(124, arc * 0.95);
  // Past 12 seats the sprite and its name fit the spacing between neighbours (the side seats stack vertically)
  const sprite = n > FULL_SEATS ? Math.max(20, arc * 0.95 - 26) : 104;
  const isHotSeat = (i: number) => mod(i - hot, n) < k;
  const hotName = Array.from({ length: k }, (_, j) => results[mod(hot + j, n)]?.participant.name ?? '').join('·');
  const hero = HERO[k] ?? HERO[3];
  // Several: the bracket spans their seats (a little short of the outer half-seats), the spotlight widens with it
  const seatStep = 360 / n;
  const bracketHalf = ((k * seatStep - seatStep * 0.3) / 2) * (Math.PI / 180);
  const glowHalf = 110 + (k > 1 ? R * Math.sin((((k - 1) / 2) * seatStep * Math.PI) / 180) : 0);

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      role="button"
      aria-label="건너뛰기"
      onClick={() => finish()}
      style={
        {
          '--u': isTv ? 'min(90vw / 640, 90vh / 768)' : 'min(100vw / 640, 100vh / 768)',
          outline: 'none',
          boxShadow: 'none',
        } as React.CSSProperties
      }
      className="fixed inset-0 z-50 overflow-hidden cursor-pointer select-none bg-slate-950/95 backdrop-blur-md animate-reveal-in"
    >
      {/* Spin: headline, ring, pointer and the name under it */}
      <div
        className="absolute inset-0 flex flex-col items-center justify-center transition-[opacity,transform] duration-300"
        style={landed ? { opacity: 0, transform: 'scale(1.12)' } : undefined}
        aria-hidden={landed}
      >
        <p
          className={`${isTv ? 'px-[5vw]' : 'px-[4vw]'} text-center font-black text-amber-200 break-keep leading-tight`}
          style={{ fontSize: u(32), marginBottom: u(16) }}
        >
          {headline} · {item.emoji} {revealLead(item, k)}
        </p>
        <div className="relative shrink-0" style={{ width: u(WHEEL_W), height: u(WHEEL_H) }}>
          <div
            className="absolute rounded-full border-dashed border-slate-400/30"
            style={{
              left: u(CX - TRACK_R),
              top: u(CY - TRACK_R),
              width: u(TRACK_R * 2),
              height: u(TRACK_R * 2),
              borderWidth: u(3),
            }}
          />
          <div
            className="absolute rounded-full"
            style={{
              left: u(CX - 110),
              top: u(CY - 345),
              width: u(220),
              height: u(230),
              background: 'radial-gradient(closest-side, rgba(253, 230, 138, .32), rgba(253, 230, 138, 0))',
              ...(k > 1 ? { left: u(CX - glowHalf), width: u(glowHalf * 2) } : null),
            }}
          />
          <div className="absolute" style={{ left: u(CX), top: u(CY) }}>
            {results.map((r, i) => {
              const isHot = isHotSeat(i);
              const isDecoy = decoy?.idx === i;
              const name = r.participant.name;
              const fs = Math.min(22, (seatW * 0.95) / Math.max(name.length, 1));
              return (
                <div
                  key={r.participant.id}
                  ref={(el) => {
                    seatRefs.current[i] = el;
                  }}
                  className="absolute left-0 top-0"
                >
                  <div
                    className="absolute text-center"
                    style={{ left: u(-seatW / 2), top: u((-70 / 104) * sprite), width: u(seatW) }}
                  >
                    <div
                      className={`relative mx-auto transition-transform duration-200 ${isDecoy && decoy?.mood === 'shock' ? 'animate-reveal-wobble' : ''}`}
                      style={{ width: u(sprite), height: u(sprite), transform: isHot ? 'scale(1.28)' : undefined }}
                    >
                      <CharacterSprite
                        character={r.participant.character}
                        color={r.participant.color}
                        accessory={r.participant.accessory}
                        mood={isDecoy ? decoy.mood : 'normal'}
                      />
                    </div>
                    <div
                      className={`font-black whitespace-nowrap ${isHot ? 'text-white' : 'text-slate-300'}`}
                      style={{ fontSize: u(fs), marginTop: u(2) }}
                    >
                      {name}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {k === 1 ? (
            <div
              className="absolute"
              style={{
                left: u(CX - 22),
                top: 0,
                width: 0,
                height: 0,
                borderLeft: `${u(22)} solid transparent`,
                borderRight: `${u(22)} solid transparent`,
                borderTop: `${u(30)} solid #FBBF24`,
                filter: 'drop-shadow(0 0 10px rgba(251, 191, 36, .8))',
              }}
            />
          ) : (
            <Bracket half={bracketHalf} />
          )}
          <div className="absolute text-center" style={{ left: u(CX - 180), top: u(CY - 60), width: u(360) }}>
            <div
              className="font-black text-white whitespace-nowrap"
              style={{ fontSize: u(Math.min(64, 340 / Math.max(hotName.length, 1))), lineHeight: 1.05 }}
            >
              {hotName}
            </div>
            <div className="font-bold text-slate-400" style={{ fontSize: u(18), marginTop: u(14) }}>
              {isTv ? '확인 버튼을 누르면 건너뜁니다' : '화면을 누르면 건너뜁니다'}
            </div>
          </div>
        </div>
      </div>

      {/* Reveal: the target grows to the centre with its name */}
      {landed && (
        <>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center animate-reveal-shake">
            <div className="relative z-10 animate-pop-in" style={{ animationDelay: '450ms' }}>
              <span
                className="inline-block rounded-full bg-rose-500 text-white font-black break-keep"
                style={{
                  fontSize: u(36),
                  padding: `${u(8)} ${u(30)}`,
                  maxWidth: isTv ? '90vw' : '92vw',
                  boxShadow: '0 8px 30px rgba(244, 63, 94, .45)',
                }}
              >
                {item.emoji} {resultTitle(item, k)}
              </span>
            </div>
            {k === 1 ? (
              <>
                <div className="relative shrink-0" style={{ width: u(410), height: u(410), marginTop: u(7) }}>
                  <div
                    className="absolute rounded-full animate-reveal-glow"
                    style={{
                      left: u(-195),
                      top: u(-56),
                      width: u(800),
                      height: u(600),
                      background: 'radial-gradient(closest-side, rgba(244, 63, 94, .45), rgba(244, 63, 94, 0))',
                    }}
                  />
                  <div
                    className="absolute inset-0 animate-reveal-grow"
                    style={{ filter: 'drop-shadow(0 10px 18px rgba(0, 0, 0, .45))' }}
                  >
                    <CharacterSprite
                      character={target.participant.character}
                      color={target.participant.color}
                      accessory={target.participant.accessory}
                      mood="sweat"
                    />
                  </div>
                </div>
                <h2
                  className="relative font-black text-white whitespace-nowrap animate-pop-in"
                  style={{
                    // Long names shrink to the screen width (inside the safe area on the TV)
                    fontSize: `min(${u(124)}, ${isTv ? '90vw' : '(100vw - 2rem)'} / ${Math.max(target.participant.name.length, 1)})`,
                    lineHeight: 1,
                    letterSpacing: '-0.02em',
                    marginTop: u(-2),
                    textShadow: `0 5px 0 rgba(0,0,0,.35), 0 0 40px ${colorOf(target.participant).solid}`,
                    animationDelay: '200ms',
                  }}
                >
                  {target.participant.name}
                </h2>
              </>
            ) : (
              <>
                <div
                  className="relative shrink-0 flex items-start justify-center"
                  style={{ gap: u(hero.gap), marginTop: u(10) }}
                >
                  <div
                    className="absolute rounded-full animate-reveal-glow"
                    style={{
                      left: '50%',
                      top: u(-40),
                      width: u(880),
                      height: u(460),
                      marginLeft: u(-440),
                      background: 'radial-gradient(closest-side, rgba(244, 63, 94, .45), rgba(244, 63, 94, 0))',
                    }}
                  />
                  {targets.map((t) => (
                    <div
                      key={t.participant.id}
                      className="relative flex flex-col items-center"
                      style={{ width: u(hero.col) }}
                    >
                      <div
                        className="animate-reveal-grow"
                        style={{
                          width: u(hero.sprite),
                          height: u(hero.sprite),
                          filter: 'drop-shadow(0 10px 18px rgba(0, 0, 0, .45))',
                        }}
                      >
                        <CharacterSprite
                          character={t.participant.character}
                          color={t.participant.color}
                          accessory={t.participant.accessory}
                          mood="sweat"
                        />
                      </div>
                      <h2
                        className="font-black text-white whitespace-nowrap animate-pop-in"
                        style={{
                          // Long names shrink to the column
                          fontSize: `min(${u(hero.name)}, ${u(hero.col * 0.98)} / ${Math.max(t.participant.name.length, 1)})`,
                          lineHeight: 1,
                          letterSpacing: '-0.02em',
                          marginTop: u(4),
                          textShadow: `0 5px 0 rgba(0,0,0,.35), 0 0 40px ${colorOf(t.participant).solid}`,
                          animationDelay: '200ms',
                        }}
                      >
                        {t.participant.name}
                      </h2>
                    </div>
                  ))}
                </div>
                <p
                  className="relative font-black text-amber-200 animate-pop-in"
                  style={{ fontSize: u(30), marginTop: u(22), lineHeight: 1.2, animationDelay: '300ms' }}
                >
                  {shareLine(item, k)}
                </p>
              </>
            )}
            <button
              ref={goRef}
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                finish();
              }}
              className="relative overflow-hidden bg-white text-slate-900 font-black cursor-pointer"
              style={{
                visibility: phase === 'ready' ? 'visible' : 'hidden',
                width: u(260),
                height: u(56),
                marginTop: u(24),
                borderRadius: u(16),
                fontSize: u(26),
                outline: `${u(4)} solid #FBBF24`,
                outlineOffset: u(4),
                boxShadow: 'none',
              }}
            >
              <i
                className="absolute left-0 top-0 bottom-0 bg-amber-200"
                style={{
                  width: phase === 'ready' ? '100%' : 0,
                  transition: phase === 'ready' ? `width ${AUTO_MS}ms linear` : undefined,
                }}
              />
              <b className="relative">결과 보기</b>
            </button>
          </div>
          <div className="absolute inset-0 bg-white opacity-0 pointer-events-none animate-reveal-flash" />
        </>
      )}
    </div>
  );
};

/** Pointer for several winners: an amber arc over the seats under it, from -half to +half (radians from 12 o'clock) */
const Bracket: React.FC<{ half: number }> = ({ half }) => {
  const at = (r: number, a: number) => `${(CX + r * Math.sin(a)).toFixed(1)} ${(CY - r * Math.cos(a)).toFixed(1)}`;
  const tick = 30;
  const d = [
    `M ${at(BRACKET_R - tick, -half)}`,
    `L ${at(BRACKET_R, -half)}`,
    `A ${BRACKET_R} ${BRACKET_R} 0 ${half * 2 > Math.PI ? 1 : 0} 1 ${at(BRACKET_R, half)}`,
    `L ${at(BRACKET_R - tick, half)}`,
  ].join(' ');
  return (
    <svg
      className="absolute left-0 top-0 overflow-visible pointer-events-none"
      style={{ width: u(WHEEL_W), height: u(WHEEL_H), filter: 'drop-shadow(0 0 10px rgba(251, 191, 36, .8))' }}
      viewBox={`0 0 ${WHEEL_W} ${WHEEL_H}`}
      aria-hidden
    >
      <path d={d} fill="none" stroke="#FBBF24" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
      <path
        d={`M ${CX - 22} ${CY - BRACKET_R - 26} L ${CX + 22} ${CY - BRACKET_R - 26} L ${CX} ${CY - BRACKET_R + 2} Z`}
        fill="#FBBF24"
      />
    </svg>
  );
};
