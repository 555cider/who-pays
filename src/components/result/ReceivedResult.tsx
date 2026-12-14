import React, { useCallback, useEffect, useRef, useState } from 'react';
import html2canvas from 'html2canvas-pro';
import { Download, House, Link2Off, Share2, Tv, Users } from 'lucide-react';
import { Participant } from '../../types';
import { APP_NAME } from '../../brand';
import { clearResultHash, readResultHash, ResultLinkRead, SharedResult } from '../../data/resultLink';
import { membersLink, PICK_KEY } from '../../data/rosterLink';
import { ResultView } from './ResultView';

/** A result page opened from a TV's QR code: the result carried by `#result=…`, or why it can't be read. */
export function useReceivedResult() {
  const [read, setRead] = useState<ResultLinkRead | null>(() => readResultHash(location.hash));
  useEffect(() => {
    // A link opened in a tab that already shows the app only changes the hash
    const onHash = () => setRead(readResultHash(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const close = useCallback(() => {
    clearResultHash();
    setRead(null);
  }, []);
  return { read, close };
}

/** Received results: date and time with the year (the page may be opened days later) */
const whenLabel = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const fileDate = (at: number) => new Date(at).toLocaleDateString('sv-SE');

const NO_TODAY = { day: '', rounds: [] };
const noop = () => {};

const FAILURE: Record<Exclude<ResultLinkRead, { ok: true }>['reason'], { title: string; body: string }> = {
  damaged: {
    title: '결과 링크가 깨졌습니다',
    body: '링크의 일부가 빠졌거나 바뀌었습니다. TV의 QR 코드를 다시 찍어 보세요.',
  },
  version: {
    title: '이 앱보다 새 판의 결과 링크입니다',
    body: '페이지를 새로 고친 뒤 다시 열어 보세요. 그래도 안 열리면 TV 앱과 이 페이지의 판이 다릅니다.',
  },
  game: {
    title: '이 앱에 없는 게임의 결과입니다',
    body: '페이지를 새로 고친 뒤 다시 열어 보세요. 그래도 안 열리면 TV 앱이 이 페이지보다 새 판입니다.',
  },
};

interface ReceivedResultPageProps {
  read: ResultLinkRead;
  /** This browser's saved members (catchphrases the link doesn't carry are kept on import) */
  members: readonly Participant[];
  onHome: () => void;
}

/**
 * The phone side of 「QR 공유」: the result card and ranking as on the TV (read-only, no reveal), image saving and
 * sharing, and the same members brought into this browser through the `#members=` import.
 */
export const ReceivedResultPage: React.FC<ReceivedResultPageProps> = ({ read, members, onHome }) => {
  if (!read.ok) {
    const f = FAILURE[read.reason];
    return (
      <div className="max-w-md w-full mx-auto px-4 pt-10 pb-16">
        <section
          role="alert"
          className="bg-white border border-slate-200 rounded-3xl p-6 flex flex-col items-center text-center"
        >
          <Link2Off className="w-10 h-10 text-slate-400" aria-hidden />
          <h2 className="mt-3 text-lg font-black text-slate-900">{f.title}</h2>
          <p className="mt-2 text-sm font-semibold text-slate-600 leading-relaxed">{f.body}</p>
          <button
            type="button"
            onClick={onHome}
            className="mt-5 w-full h-12 flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[15px] font-extrabold text-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <House className="w-4 h-4 text-slate-500" aria-hidden />
            <span>홈</span>
          </button>
        </section>
      </div>
    );
  }
  const r = read.result;
  return (
    <ResultView
      gameId={r.gameId}
      results={r.results}
      betSettings={r.betSettings}
      onPlayAgain={noop}
      onReplayWithout={noop}
      onChangeParticipants={noop}
      onOtherGame={noop}
      canOtherGame={false}
      today={NO_TODAY}
      members={[]}
      received={{
        at: r.at,
        group: r.group,
        banner: <Banner at={r.at} />,
        after: <SameMembers result={r} saved={members} />,
        bar: (card) => <ReceivedBar card={card} result={r} />,
      }}
    />
  );
};

const Banner: React.FC<{ at: number }> = ({ at }) => (
  <div className="mb-3 flex items-center gap-2.5 px-4 py-3 bg-white border border-slate-200 rounded-2xl">
    <Tv className="w-[18px] h-[18px] text-slate-500 shrink-0" aria-hidden />
    <h2 className="text-[15px] font-extrabold text-slate-900">TV에서 받은 결과</h2>
    <span className="ml-auto text-[13px] font-bold text-slate-500 tabular-nums">{whenLabel.format(at)}</span>
  </div>
);

const SameMembers: React.FC<{ result: SharedResult; saved: readonly Participant[] }> = ({ result, saved }) => {
  const start = () => {
    const stamp = Date.now().toString(36);
    const incoming = result.results.map(({ participant: p }, i) => ({
      ...p,
      // Fresh ids: positions would match other members from an earlier link
      id: `m-${stamp}-${i}`,
      // The link carries only the 1st's catchphrase; a member saved here under the same name keeps theirs
      catchphrase: p.catchphrase ?? saved.find((s) => s.name.trim() === p.name.trim())?.catchphrase,
    }));
    // Same page, new hash: the lobby opens with the members import dialog (no reload, no extra history entry);
    // `pick`: accepting it picks exactly these members for the next game
    location.replace(`${membersLink(incoming)}&${PICK_KEY}`);
  };
  return (
    <section className="mt-4 p-4 bg-white border border-slate-200 rounded-3xl">
      <div className="flex items-center gap-2">
        <Users className="w-4 h-4 text-slate-500" aria-hidden />
        <h3 className="text-[15px] font-extrabold text-slate-900">같은 멤버로 한 판 더</h3>
      </div>
      <p className="mt-1.5 text-sm font-semibold text-slate-600 leading-relaxed">
        {APP_NAME}를 이 폰에서 열고 멤버 {result.results.length}명을 불러옵니다.
      </p>
      <button
        type="button"
        onClick={start}
        className="mt-3 w-full h-[46px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[15px] font-extrabold text-slate-800 active:scale-95 transition-all cursor-pointer"
      >
        이 멤버로 시작
      </button>
    </section>
  );
};

/** The result card as a PNG (same look as ResultShell's 이미지 공유) */
async function cardImage(card: HTMLElement): Promise<Blob> {
  const canvas = await html2canvas(card, { scale: 2, useCORS: true, backgroundColor: '#FFFBEB', logging: false });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('no image');
  return blob;
}

const BAR_BUTTON =
  'flex items-center justify-center gap-2 px-3 py-3 rounded-xl font-bold text-sm sm:text-base whitespace-nowrap active:scale-95 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait';

/**
 * 이미지 저장 · 공유 in place of the replay bar. The image is made once the page is drawn, so 공유 can open the share
 * sheet straight from the tap (Safari refuses a share that waits on a slow task after the tap).
 */
const ReceivedBar: React.FC<{ card: React.RefObject<HTMLDivElement | null>; result: SharedResult }> = ({
  card,
  result,
}) => {
  const image = useRef<Promise<Blob> | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const getImage = () => {
    if (!image.current && card.current) {
      image.current = cardImage(card.current);
      // A failed try is not kept: the next tap tries again
      image.current.catch(() => (image.current = null));
    }
    return image.current ?? Promise.reject(new Error('no card'));
  };
  useEffect(() => {
    // After the fonts and character sprites have settled
    const t = setTimeout(() => void getImage().catch(() => {}), 600);
    return () => clearTimeout(t);
  }, []);

  const fileName = `who-pays_${result.gameId}_${fileDate(result.at)}.png`;
  const save = async () => {
    setFailed(null);
    setBusy(true);
    try {
      const url = URL.createObjectURL(await getImage());
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      setFailed('이미지를 만들지 못했습니다. 다시 눌러 보세요.');
    } finally {
      setBusy(false);
    }
  };
  const share = async () => {
    setFailed(null);
    setBusy(true);
    try {
      const file = new File([await getImage()], fileName, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: APP_NAME });
      } else if (navigator.share) {
        // No file sharing here (desktop browsers): the link to this page instead
        await navigator.share({ title: APP_NAME, url: location.href });
      } else {
        setFailed('이 브라우저는 공유를 지원하지 않습니다. 이미지 저장을 쓰세요.');
      }
    } catch (e) {
      // Closing the share sheet is not a failure
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        setFailed('공유하지 못했습니다. 이미지 저장을 쓰세요.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 shadow-lg">
      <div className="mx-auto max-w-xl grid grid-cols-2 gap-2 sm:gap-2.5">
        <button
          type="button"
          onClick={save}
          disabled={busy}
          title="결과 이미지 PNG 저장"
          className={`${BAR_BUTTON} bg-white hover:bg-slate-50 border border-slate-300 text-slate-800`}
        >
          <Download className="w-4 h-4 text-slate-500" aria-hidden />
          <span>이미지 저장</span>
        </button>
        <button
          type="button"
          onClick={share}
          disabled={busy}
          title="결과 이미지 공유"
          className={`${BAR_BUTTON} bg-gradient-to-r from-amber-700 to-orange-700 hover:from-amber-800 hover:to-orange-800 text-white font-black shadow-md`}
        >
          <Share2 className="w-4 h-4" aria-hidden />
          <span>공유</span>
        </button>
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-center text-xs font-semibold text-rose-600">
          {failed}
        </p>
      )}
    </div>
  );
};
