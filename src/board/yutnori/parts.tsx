import React, { useEffect, useRef } from 'react';
import {
  ArrowRight,
  Ban,
  CircleOff,
  CornerDownLeft,
  Flag,
  Layers,
  Plus,
  RotateCw,
  Swords,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { MEMBER_COLORS } from '../../data/roster';
import { MARKED_STICK } from '../../games/yut/engine';
import { prefersReducedMotion } from '../../utils/motion';
import type { Team } from '../types';
import { CENTER, RESULT_LABEL, type LogEntry, type YutnoriState } from './engine';

/** "말" for one piece, "2동" for a stack */
export const stackName = (n: number) => (n > 1 ? `${n}동` : '말');

/** 이면/면 after a result word (걸이면, 모면) */
export const ifWord = (label: string) => {
  const code = label.charCodeAt(label.length - 1) - 0xac00;
  return `${label}${code >= 0 && code % 28 !== 0 ? '이면' : '면'}`;
};

const STATION_NAME: Record<number, string> = { 5: '모', 10: '뒷모', [CENTER]: '방' };

/**
 * Four sticks: they tumble while `rolling`, then lie showing `faces` (true = flat, the marked one reads 백). `off`:
 * the last throw fell off the mat (낙), the sticks lie scattered and faded. `height` is in frame pixels (--bu).
 */
export const Sticks: React.FC<{ faces: boolean[] | null; rolling: boolean; height: number; off?: boolean }> = ({
  faces,
  rolling,
  height,
  off = false,
}) => {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    if (!rolling) return;
    const reduce = prefersReducedMotion();
    const anims = refs.current.map((el, i) =>
      el?.animate(
        reduce
          ? [{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }]
          : [
              { transform: 'translateY(0) rotate(0deg)' },
              { transform: `translateY(-70%) rotate(${i % 2 ? 200 : -170}deg)`, offset: 0.45 },
              { transform: `translateY(-10%) rotate(${i % 2 ? 330 : -300}deg)`, offset: 0.8 },
              { transform: 'translateY(0) rotate(360deg)' },
            ],
        { duration: 650, delay: i * 25, easing: 'ease-out', iterations: Infinity },
      ),
    );
    return () => anims.forEach((a) => a?.cancel());
  }, [rolling]);
  const f = rolling || !faces || faces.length !== 4 ? [false, false, false, false] : faces;
  const scattered = off && !rolling;
  return (
    <div
      className={`flex items-end gap-1.5 shrink-0 transition-opacity ${scattered ? 'opacity-35' : ''}`}
      style={{ height: `calc(var(--bu) * ${height})` }}
      aria-hidden
    >
      {f.map((flat, i) => (
        <div
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className={`relative h-full border-2 ${
            flat
              ? 'rounded-md bg-amber-50 border-amber-500'
              : 'rounded-full bg-gradient-to-r from-amber-800 via-amber-600 to-amber-800 border-amber-900'
          }`}
          style={{
            width: `calc(var(--bu) * ${height * 0.3})`,
            transform: scattered ? `rotate(${[-28, 14, -9, 33][i]}deg)` : undefined,
          }}
        >
          {flat && i === MARKED_STICK && (
            <span className="absolute inset-0 flex items-center justify-center text-[length:calc(var(--bu)*10)] font-black text-rose-600">
              백
            </span>
          )}
          {!flat && <span className="absolute inset-x-[30%] top-[22%] bottom-[22%] border-y-2 border-amber-200/60" />}
        </div>
      ))}
    </div>
  );
};

export interface LogLine {
  text: string;
  Icon: LucideIcon;
  hot: boolean;
}

export function logLine(e: LogEntry, teams: Team[]): LogLine {
  const color = (t: number) => MEMBER_COLORS[teams[t].color].name;
  switch (e.kind) {
    case 'bonus':
      return { text: '한 번 더', Icon: RotateCw, hot: false };
    case 'new':
      return { text: '새 말', Icon: Plus, hot: false };
    case 'stack':
      return { text: `${color(e.team)} 말 업기 · ${e.count}동`, Icon: Layers, hot: false };
    case 'shortcut':
      return { text: `${STATION_NAME[e.station ?? 0] ?? ''}에서 지름길`, Icon: CornerDownLeft, hot: false };
    case 'arrive':
      return { text: `${color(e.team)} ${stackName(e.count)} 도착 · ${e.home}동째`, Icon: Flag, hot: false };
    case 'capture':
      return {
        text: `${color(e.victim ?? 0)} ${stackName(e.count)} 잡기${e.reversal ? ' · 역전' : ''}`,
        Icon: Swords,
        hot: true,
      };
    case 'back':
      return { text: '한 칸 뒤로', Icon: Undo2, hot: false };
    case 'discard':
      return { text: '움직일 말 없어 버림', Icon: Ban, hot: false };
    case 'nak':
      return { text: '멍석 밖으로 · 무효', Icon: CircleOff, hot: true };
    default:
      return { text: `${stackName(e.count)} 이동`, Icon: ArrowRight, hot: false };
  }
}

/** Recent moves, newest first (desktop side panel) */
export const LogCard: React.FC<{
  game: YutnoriState;
  teams: Team[];
  nameOf: (team: number, turn: number) => string;
}> = ({ game, teams, nameOf }) => {
  const rows = game.log.slice(-5).reverse();
  return (
    // Takes the panel's height left over (newest rows first, the rest drop out); gone when not even one row fits
    <div className="panel-rest hidden lg:block">
      <div className="h-full flex flex-col rounded-2xl bg-white border border-slate-200 px-3 py-2">
        <div className="text-xs font-bold text-slate-600 mb-1">최근 기록</div>
        <ol className="panel-rest-rows">
          {rows.length === 0 && <li className="h-8 flex items-center text-sm text-slate-400">아직 기록 없음</li>}
          {rows.map((e, i) => {
            const l = logLine(e, teams);
            return (
              <li
                key={game.log.length - i}
                className={`flex items-center gap-2 h-8 text-sm ${l.hot ? 'font-bold text-rose-700' : 'text-slate-700'}`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: MEMBER_COLORS[teams[e.team].color].solid }}
                />
                <span className="w-12 font-black text-slate-900 truncate">{nameOf(e.team, e.turn)}</span>
                <span className="w-8 font-black">{RESULT_LABEL[e.result]}</span>
                <span className="truncate flex-1">{l.text}</span>
                <l.Icon className={`w-4 h-4 shrink-0 ${l.hot ? 'text-rose-600' : 'text-slate-400'}`} aria-hidden />
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};
