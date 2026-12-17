import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { useSettings, type BackdropMode } from '@/settings/store';

import { BACKDROPS, type BackdropPhoto } from './photos';
import { dayNumber, nextDayStart, photoForDay } from './rotation';

// One "today" for the whole app, so every screen changes its forest at the same moment.
let today = dayNumber(Date.now());
const listeners = new Set<() => void>();

function refreshToday() {
  const now = dayNumber(Date.now());
  if (now === today) return;
  today = now;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Today as a day number. Kept current at midnight and when the app returns to the foreground. */
function useToday(): number {
  const day = useSyncExternalStore(subscribe, () => today);
  useEffect(() => {
    refreshToday();
    // Timers stand still while the app is in the background, hence the second check on return.
    const atMidnight = setTimeout(refreshToday, nextDayStart(Date.now()) - Date.now() + 1000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshToday();
    });
    return () => {
      clearTimeout(atMidnight);
      sub.remove();
    };
  }, [day]);
  return day;
}

export interface BackdropState {
  mode: BackdropMode;
  /** The photograph on screen now. */
  photo: BackdropPhoto;
  /** Today's photograph in the rotation, whether or not the rotation is on. */
  todays: BackdropPhoto;
}

export function useBackdrop(): BackdropState {
  const mode = useSettings((s) => s.backdropMode);
  const chosen = useSettings((s) => s.backdropPhoto);
  const day = useToday();
  const todays = BACKDROPS[photoForDay(day, BACKDROPS.length)];
  // A saved photograph that has since been removed falls back to the first.
  const fixed = BACKDROPS.find((photo) => photo.id === chosen) ?? BACKDROPS[0];
  return { mode, photo: mode === 'fixed' ? fixed : todays, todays };
}
