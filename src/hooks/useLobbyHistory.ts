import { useCallback, useEffect, useRef } from 'react';

/** Marks the history entry pushed when the app leaves the lobby. */
const HISTORY_KEY = 'whoPaysInGame';

/**
 * Leaving the lobby adds one history entry, so the browser's / phone's back button returns to the lobby instead of
 * leaving the app. Game and result share that entry. Returns the in-app "back to lobby" action, which always leaves.
 *
 * `onBackBlocked`, while set, keeps a back press on the screen: the entry is pushed again and the callback asks the
 * players (a board game must not be lost to one stray back press).
 */
export function useLobbyHistory(inLobby: boolean, showLobby: () => void, onBackBlocked?: () => void): () => void {
  const blocked = useRef(onBackBlocked);
  useEffect(() => {
    blocked.current = onBackBlocked;
  }, [onBackBlocked]);
  // Set while our own history.back() is on its way, so the pop it causes is not blocked
  const leaving = useRef(false);

  useEffect(() => {
    if (!inLobby && !history.state?.[HISTORY_KEY]) {
      history.pushState({ ...history.state, [HISTORY_KEY]: true }, '');
    }
  }, [inLobby]);
  useEffect(() => {
    const onPop = () => {
      if (history.state?.[HISTORY_KEY]) return;
      if (blocked.current && !leaving.current) {
        history.pushState({ ...history.state, [HISTORY_KEY]: true }, '');
        blocked.current();
        return;
      }
      leaving.current = false;
      showLobby();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [showLobby]);
  // Pop our entry when it's there, so a later back press doesn't land on it again
  return useCallback(() => {
    if (history.state?.[HISTORY_KEY]) {
      leaving.current = true;
      history.back();
    } else showLobby();
  }, [showLobby]);
}
