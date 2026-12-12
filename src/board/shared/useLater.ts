import { useCallback, useEffect, useRef } from 'react';

/**
 * Scheduled steps of a board screen (stone falls, win sequence, 시간 초과 pause). A step that ran is forgotten; the
 * ones still pending are all cleared on unmount, so 경기 중단 leaves no sound or state update behind.
 */
export function useLater() {
  const pending = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const set = pending.current;
    return () => {
      set.forEach(clearTimeout);
      set.clear();
    };
  }, []);
  return useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      pending.current.delete(id);
      fn();
    }, ms);
    pending.current.add(id);
    return id;
  }, []);
}
