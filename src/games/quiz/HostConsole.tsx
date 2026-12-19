import React, { useEffect, useRef, useState } from 'react';
import { isTyping } from '../../utils/dom';
import {
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Keyboard,
  Lightbulb,
  MonitorUp,
  RotateCcw,
  SkipForward,
  Unplug,
  Undo2,
  X,
} from 'lucide-react';
import { CHANNEL_NAME, HOST_SILENCE_MS, HostAction, HostMessage, HostState, MainMessage } from './hostLink';
import { APP_NAME } from '../../brand';
import { useLatest } from '../shared/hooks';

const PHASE_CAPTION: Record<string, string> = {
  interlude: '다음 문제 정답',
  question: '정답',
  judge: '정답 공개 중 · 맞힌 사람 선택',
  reveal: '정답 공개 중',
  'tiebreak-intro': '연장전 안내 중',
  done: '퀴즈 끝',
};

/**
 * The 진행자 창 page (?host=quiz): the answer ahead of time plus every MC control,
 * driving the quiz running in the main window on the TV.
 */
export const HostConsole: React.FC = () => {
  const [s, setS] = useState<HostState | null>(null);
  const [ended, setEnded] = useState(false);
  const [lost, setLost] = useState(false);
  /** The answer stays covered until the MC confirms this window is on the laptop, not the TV */
  const [peek, setPeek] = useState(false);
  const chRef = useRef<BroadcastChannel | null>(null);
  const stateRef = useLatest(s);
  const sidRef = useRef('');
  const lastSeen = useRef(0);

  useEffect(() => {
    document.title = `진행자 창 · ${APP_NAME}`;
    if (!('BroadcastChannel' in window)) return;
    const ch = new BroadcastChannel(CHANNEL_NAME);
    chRef.current = ch;
    ch.onmessage = (ev: MessageEvent<MainMessage>) => {
      const m = ev.data;
      if (m?.t === 'ping') {
        ch.postMessage({ t: 'here' } satisfies HostMessage);
      } else if (m?.t === 'state') {
        // Stay with one quiz screen; take another only when ours is gone or silent
        const stale = Date.now() - lastSeen.current > HOST_SILENCE_MS;
        if (sidRef.current && m.sid !== sidRef.current && !stale) return;
        sidRef.current = m.sid;
        lastSeen.current = Date.now();
        setS(m.s);
        setEnded(false);
        setLost(false);
      } else if (m?.t === 'end' && m.sid === sidRef.current) {
        sidRef.current = '';
        setS(null);
        setEnded(true);
        setLost(false);
      }
    };
    ch.postMessage({ t: 'hello' } satisfies HostMessage);
    const watch = window.setInterval(() => {
      if (sidRef.current && Date.now() - lastSeen.current > HOST_SILENCE_MS) setLost(true);
    }, 500);
    return () => {
      window.clearInterval(watch);
      ch.close();
    };
  }, []);

  const lostRef = useLatest(lost);
  const send = (a: HostAction, id?: string) => {
    if (!sidRef.current || lostRef.current) return;
    chRef.current?.postMessage({ t: 'act', sid: sidRef.current, a, id } satisfies HostMessage);
  };

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey || isTyping(ev.target)) return;
      const st = stateRef.current;
      if (!st) return;
      const numpad = /^Numpad(\d)$/.exec(ev.code);
      const digit = /^Digit(\d)$/.exec(ev.code) ?? (numpad && /^\d$/.test(ev.key) ? numpad : null);
      if (numpad && !digit) return;
      if (digit) {
        const d = Number(digit[1]);
        const p = st.players[d === 0 ? 9 : d - 1];
        if (!p) return;
        ev.preventDefault();
        send(ev.shiftKey ? 'wrong' : 'award', p.id);
        return;
      }
      const t = ev.target as HTMLElement | null;
      const ownKey = t?.tagName === 'BUTTON' && t.matches(':focus-visible');
      if (ev.code === 'Space') {
        if (ownKey) return;
        ev.preventDefault();
        send('space');
      } else if (ev.key === 'Enter') {
        if (ownKey) return;
        ev.preventDefault();
        send('next');
      } else if (ev.key === 'Backspace') {
        ev.preventDefault();
        send('undo');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!s) {
    return (
      <main className="min-h-screen bg-stone-900 text-white p-5 sm:p-8 flex flex-col gap-6">
        <Header />
        <section className="rounded-2xl bg-stone-800 border border-stone-700 p-5 sm:p-6 flex flex-col gap-4">
          <h2 className="text-xl font-black">{ended ? '퀴즈가 끝났습니다' : '퀴즈 시작을 기다리는 중'}</h2>
          <p className="text-sm text-stone-300 break-keep">
            {ended
              ? '이 창은 열어 두면 다음 퀴즈에도 이어서 정답이 나옵니다.'
              : '원래 창에서 퀴즈를 시작하면 여기에 정답이 먼저 나옵니다.'}
          </p>
          <ol className="flex flex-col gap-2.5 text-sm text-stone-200">
            {[
              'TV를 노트북에 연결하고 화면 모드를 「확장」으로 둡니다 (Windows: Win + P)',
              '원래 창을 TV로 옮기고 F11로 전체 화면',
              '이 창은 노트북 화면에 두고 진행자만 봅니다',
            ].map((t, i) => (
              <li key={t} className="flex gap-3">
                <span className="shrink-0 w-6 h-6 rounded-full bg-amber-400 text-stone-900 text-xs font-black flex items-center justify-center">
                  {i + 1}
                </span>
                <span className="break-keep pt-0.5">{t}</span>
              </li>
            ))}
          </ol>
        </section>
      </main>
    );
  }

  const live = !lost && !s.paused;
  const asking = live && s.started && s.phase === 'question';
  // The main window showed the answer without this window's help; pick who got it
  const judging = live && s.started && s.phase === 'judge';
  const out = s.phase === 'reveal' || s.phase === 'judge';
  const showAnswer = !!s.answer && s.phase !== 'done' && s.phase !== 'tiebreak-intro';
  // On reveal the answer is on the TV anyway
  const covered = showAnswer && !peek && !out;

  return (
    <main className="min-h-screen bg-stone-900 text-white p-3 sm:p-5 flex flex-col gap-3">
      <Header
        title={`${s.emoji} ${s.title}`}
        counter={s.counter}
        final={s.final && s.phase !== 'done' ? s.multiplier : 0}
        tiebreak={s.tiebreak}
      />

      {lost && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl bg-rose-600 px-4 py-3">
          <Unplug className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
          <div>
            <p className="font-black">원래 창과 연결이 끊겼습니다</p>
            <p className="text-sm text-rose-100 break-keep">
              원래 창을 닫았거나 새로 고친 것 같습니다. 원래 창에서 퀴즈를 다시 시작하면 이 창에 이어서 나옵니다.
            </p>
          </div>
        </div>
      )}

      {/* answer */}
      <section
        aria-label="정답"
        className={`rounded-2xl p-4 sm:p-5 flex flex-col gap-2 border-2 ${
          out ? 'bg-stone-800 border-stone-600' : 'bg-amber-400 border-amber-300 text-stone-900'
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-sm font-black">
          <span className="flex items-center gap-2">
            {PHASE_CAPTION[s.phase]}
            {s.label && (
              <span
                className={`px-2 py-0.5 rounded-full text-xs ${out ? 'bg-stone-700 text-stone-200' : 'bg-stone-900/10'}`}
              >
                {s.label}
              </span>
            )}
          </span>
          <span className="flex items-center gap-2">
            {s.paused && !lost && <span className="px-2.5 py-1 rounded-full bg-stone-900 text-white">일시 정지</span>}
            {asking && (
              <span className="px-2.5 py-1 rounded-full bg-stone-900 text-white tabular-nums">
                {s.tiebreak ? '연장 문제' : `지금 ${s.points}점`} · {s.secsLeft}초
              </span>
            )}
            {peek && !out && showAnswer && (
              <button
                type="button"
                onClick={() => setPeek(false)}
                className="flex items-center gap-1 min-h-8 px-2.5 rounded-full bg-stone-900/10 hover:bg-stone-900/20 text-xs cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5" aria-hidden />
                정답 가리기
              </button>
            )}
          </span>
        </div>
        {covered ? (
          <button
            type="button"
            onClick={() => setPeek(true)}
            className="flex flex-col items-start gap-1 rounded-xl bg-stone-900 text-white px-4 py-3 text-left hover:bg-stone-800 cursor-pointer"
          >
            <span className="flex items-center gap-2 text-lg font-black">
              <Eye className="w-5 h-5 text-amber-400" aria-hidden />
              정답 보기
            </span>
            <span className="text-xs text-stone-300 break-keep">
              이 창이 TV가 아니라 노트북 화면에 있는지 확인한 뒤 누르세요. 한 번 누르면 계속 보입니다.
            </span>
          </button>
        ) : showAnswer ? (
          <p className="text-4xl sm:text-5xl font-black leading-tight break-keep">{s.answer}</p>
        ) : (
          <p className="text-2xl font-black break-keep">
            {s.phase === 'tiebreak-intro' ? s.tiebreakText : '수고하셨습니다'}
          </p>
        )}
        {showAnswer && !covered && s.hint && (
          <p
            className={`flex items-start gap-1.5 text-sm font-bold break-keep ${out ? 'text-stone-300' : 'text-stone-800'}`}
          >
            <Lightbulb className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
            마지막 단계 힌트: {s.hint}
          </p>
        )}
        {s.phase === 'reveal' && s.revealText && (
          <p className="text-sm font-bold text-amber-300 break-keep">{s.revealText}</p>
        )}
      </section>

      {/* controls */}
      <div className="flex gap-2">
        {s.phase === 'question' || s.phase === 'judge' ? (
          <button
            type="button"
            onClick={() => send('skip')}
            disabled={!asking && !judging}
            className="flex-1 flex items-center justify-center gap-1.5 min-h-12 rounded-xl bg-stone-700 font-black hover:bg-stone-600 disabled:opacity-40 cursor-pointer"
          >
            {judging ? <X className="w-4 h-4" aria-hidden /> : <SkipForward className="w-4 h-4" aria-hidden />}
            {judging ? '아무도 못 맞힘' : '패스'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => send('next')}
            disabled={!live || !s.started || s.phase === 'done'}
            className="flex-1 flex items-center justify-center gap-1.5 min-h-12 rounded-xl bg-white text-stone-900 font-black hover:bg-stone-100 disabled:opacity-40 cursor-pointer"
          >
            다음 문제
            <ChevronRight className="w-4 h-4" aria-hidden />
          </button>
        )}
        {s.phase === 'reveal' && s.canUndo && (
          <button
            type="button"
            onClick={() => send('undo')}
            disabled={!live}
            className="flex-1 flex items-center justify-center gap-1.5 min-h-12 rounded-xl bg-stone-700 font-black hover:bg-stone-600 disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" aria-hidden />
            취소
          </button>
        )}
      </div>

      {/* players */}
      <ul aria-label="참가자" className="grid gap-1.5 min-[680px]:grid-cols-2">
        {s.players.map((p, i) => {
          const off = !p.eligible;
          return (
            <li
              key={p.id}
              className={`flex items-center gap-2 rounded-xl px-2.5 py-1.5 bg-stone-800 ${off ? 'opacity-40' : ''}`}
            >
              <span
                className="w-6 h-6 shrink-0 rounded-md bg-stone-700 text-stone-300 text-xs font-black flex items-center justify-center tabular-nums"
                aria-hidden
              >
                {i < 10 ? (i + 1) % 10 : ''}
              </span>
              <span className="text-xl shrink-0" aria-hidden>
                {p.emoji}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-black truncate">{p.name}</span>
                <span className="block text-xs text-stone-400 tabular-nums">
                  {p.score}점 · {p.rank}위{off ? ' · 연장 대상 아님' : ''}
                  {p.locked && !asking && <span className="text-rose-300 font-bold"> · 오답</span>}
                  {p.danger && <span className="text-rose-400 font-bold"> · 위기</span>}
                </span>
              </span>
              {p.locked && asking ? (
                <button
                  type="button"
                  onClick={() => send('unlock', p.id)}
                  className="flex items-center gap-1 min-h-11 px-3 rounded-lg bg-stone-700 text-xs font-black text-stone-200 hover:bg-stone-600 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden />
                  오답 취소
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => send('wrong', p.id)}
                    disabled={!asking || off}
                    aria-label={`${p.name} 오답`}
                    className="flex items-center gap-1 min-h-11 px-3 rounded-lg bg-stone-700 text-sm font-black text-rose-300 hover:bg-stone-600 disabled:opacity-30 cursor-pointer disabled:cursor-default"
                  >
                    <X className="w-4 h-4" aria-hidden />
                    오답
                  </button>
                  <button
                    type="button"
                    onClick={() => send('award', p.id)}
                    disabled={!(asking || (judging && !p.locked)) || off}
                    aria-label={`${p.name} 정답`}
                    className="flex items-center gap-1 min-h-11 px-4 rounded-lg bg-emerald-500 text-sm font-black text-stone-950 hover:bg-emerald-400 disabled:opacity-30 cursor-pointer disabled:cursor-default"
                  >
                    <Check className="w-4 h-4" aria-hidden />
                    정답
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>

      <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-400">
        <Keyboard className="w-4 h-4" aria-hidden />
        <span>숫자 정답</span>
        <span>Shift + 숫자 오답</span>
        <span>Space 패스 (공개 중엔 다음 문제)</span>
        <span>Enter 다음 문제</span>
        <span>Backspace 취소</span>
      </p>
    </main>
  );
};

const Header: React.FC<{ title?: string; counter?: string; final?: number; tiebreak?: boolean }> = ({
  title,
  counter,
  final,
  tiebreak,
}) => (
  <header className="flex items-center justify-between gap-3">
    <div className="flex items-center gap-2 min-w-0">
      <MonitorUp className="w-5 h-5 text-amber-400 shrink-0" aria-hidden />
      <h1 className="font-black truncate">
        진행자 창{title && <span className="text-stone-400 font-bold"> · {title}</span>}
      </h1>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      {!!final && <span className="px-2 py-0.5 rounded-full bg-rose-600 text-xs font-black">점수 {final}배</span>}
      {counter && (
        <span className={`text-sm font-black tabular-nums ${tiebreak ? 'text-rose-300' : ''}`}>{counter}</span>
      )}
    </div>
  </header>
);
