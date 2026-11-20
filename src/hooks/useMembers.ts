import { useCallback, useEffect, useRef, useState } from 'react';
import { Participant } from '../types';
import { parseSavedMembers } from '../data/roster';
import { clearMembersHash, mergeMembers, readMembersFromHash } from '../data/rosterLink';
import { readJson, STORAGE_KEYS, writeJson } from '../data/storage';

/** The saved member list and every edit the lobby makes to it, persisted on each change. */
export function useMembers() {
  // A fresh browser starts empty: members are added in the lobby or arrive through a shared link
  const [members, setMembers] = useState<Participant[]>(() => parseSavedMembers(readJson(STORAGE_KEYS.members)) ?? []);
  // Written only after an edit: loading must never overwrite what's stored (e.g. data this build can't read)
  const loaded = useRef(members);
  useEffect(() => {
    if (members !== loaded.current) writeJson(STORAGE_KEYS.members, members);
  }, [members]);

  const toggle = useCallback((id: string) => {
    setMembers((ms) => ms.map((p) => (p.id === id ? { ...p, selected: !p.selected } : p)));
  }, []);
  const selectAll = useCallback((selected: boolean) => {
    setMembers((ms) => ms.map((p) => ({ ...p, selected })));
  }, []);
  /** Adds a new member or replaces an edited one (same id) */
  const save = useCallback((member: Participant) => {
    setMembers((ms) =>
      ms.some((p) => p.id === member.id) ? ms.map((p) => (p.id === member.id ? member : p)) : [...ms, member],
    );
  }, []);
  const remove = useCallback((id: string) => {
    setMembers((ms) => ms.filter((p) => p.id !== id));
  }, []);
  const merge = useCallback((incoming: Participant[]) => {
    setMembers((ms) => mergeMembers(ms, incoming));
  }, []);

  return { members, toggle, selectAll, save, remove, merge };
}

/** Members carried by a shared link (`#members=…`), waiting for the user to accept them. */
export function useIncomingMembers() {
  const [incoming, setIncoming] = useState<Participant[] | null>(() => readMembersFromHash());
  useEffect(() => {
    if (location.hash) clearMembersHash();
    // A link pasted into a tab that already shows the app only changes the hash: no reload, so listen for it
    const onHash = () => {
      const members = readMembersFromHash();
      if (members) setIncoming(members);
      if (location.hash) clearMembersHash();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const dismiss = useCallback(() => setIncoming(null), []);
  return { incoming, dismiss };
}
