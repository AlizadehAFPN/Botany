/**
 * User preferences, persisted synchronously in SQLite-backed key-value storage
 * (so the saved theme is applied on the very first frame).
 *
 * To add a setting: add it to `Settings` and `DEFAULT_SETTINGS`. If its type or
 * meaning changes later, bump `version` and handle it in `migrate`.
 */
import Storage from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DEFAULT_RETENTION } from '@/features/flashcards/scheduler';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ExamFeedback = 'immediate' | 'end';
export type BackdropMode = 'rotate' | 'fixed';

export interface Settings {
  theme: ThemePreference;
  /** The forest behind the app: a new photograph each day, or always the one in `backdropPhoto`. */
  backdropMode: BackdropMode;
  /** The photograph kept when `backdropMode` is 'fixed': an id from features/backdrop/photos.ts. */
  backdropPhoto: string;
  /** Multiplier for reading text size. */
  textScale: number;
  /** Never-seen flashcards introduced per day. */
  newCardsPerDay: number;
  /** The chance of recalling a card that its next review is timed for (0..1). */
  desiredRetention: number;
  haptics: boolean;
  examQuestionCount: number;
  /** Minutes, or 0 for no time limit. */
  examTimeLimit: number;
  examFeedback: ExamFeedback;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  backdropMode: 'rotate',
  backdropPhoto: 'mossy-tree',
  textScale: 1,
  // The app is for constant review, so new cards are let in generously.
  newCardsPerDay: 100,
  desiredRetention: DEFAULT_RETENTION,
  haptics: true,
  examQuestionCount: 10,
  examTimeLimit: 0,
  examFeedback: 'immediate',
};

interface SettingsStore extends Settings {
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
}

const syncStorage = {
  getItem: (key: string) => Storage.getItemSync(key),
  setItem: (key: string, value: string) => Storage.setItemSync(key, value),
  removeItem: (key: string) => {
    Storage.removeItemSync(key);
  },
};

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      update: (patch) => set(patch),
      reset: () => set(DEFAULT_SETTINGS),
    }),
    {
      name: 'settings',
      version: 2,
      storage: createJSONStorage(() => syncStorage),
      partialize: ({ update: _update, reset: _reset, ...settings }) => settings,
      migrate: (persisted, version) => {
        const saved = (persisted ?? {}) as Partial<Settings>;
        // v2: the default new cards per day went from 20 to 100. Raise a saved value still at the old default.
        if (version < 2 && saved.newCardsPerDay === 20) saved.newCardsPerDay = DEFAULT_SETTINGS.newCardsPerDay;
        return saved as SettingsStore;
      },
      // Fill in settings added after the user's data was saved.
      merge: (persisted, current) => ({ ...current, ...(persisted as Partial<Settings>) }),
    },
  ),
);

/** Read settings outside React (e.g. in event handlers). */
export const getSettings = (): Settings => useSettings.getState();
