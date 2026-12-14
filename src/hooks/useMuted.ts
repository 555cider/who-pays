import { useSyncExternalStore } from 'react';
import { sound } from '../utils/sound';

const subscribe = (listener: () => void) => sound.subscribe(listener);
const toggleMuted = () => {
  sound.toggleMute();
};
const toggleMusic = () => {
  sound.toggleMusic();
};

/**
 * The sound's muted state and its toggle, shared by every sound button on screen (the app header, the TV game bar):
 * a press on one shows on the others.
 */
export function useMuted(): [boolean, () => void] {
  const muted = useSyncExternalStore(subscribe, () => sound.getIsMuted());
  return [muted, toggleMuted];
}

/** The background music setting and its toggle, shared the same way */
export function useMusicOn(): [boolean, () => void] {
  const on = useSyncExternalStore(subscribe, () => sound.getMusicOn());
  return [on, toggleMusic];
}
