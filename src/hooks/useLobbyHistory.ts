import { useCallback, useEffect } from 'react';

/** Marks the history entry pushed when the app leaves the lobby. */
const HISTORY_KEY = 'whoPaysInGame';

/**
 * Leaving the lobby adds one history entry, so the browser's / phone's back button returns to the lobby instead of
 * leaving the app. Game and result share that entry. Returns the in-app "back to lobby" action.
 */
export function useLobbyHistory(inLobby: boolean, showLobby: () => void): () => void {
  useEffect(() => {
    if (!inLobby && !history.state?.[HISTORY_KEY]) {
      history.pushState({ ...history.state, [HISTORY_KEY]: true }, '');
    }
  }, [inLobby]);
  useEffect(() => {
    const onPop = () => {
      if (!history.state?.[HISTORY_KEY]) showLobby();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [showLobby]);
  // Pop our entry when it's there, so a later back press doesn't land on it again
  return useCallback(() => {
    if (history.state?.[HISTORY_KEY]) history.back();
    else showLobby();
  }, [showLobby]);
}
