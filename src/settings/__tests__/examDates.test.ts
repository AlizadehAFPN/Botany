/**
 * The plant course's exam date is a default, so a phone that starts fresh studies toward it too,
 * while a date the user removed (or changed) stays as they left it.
 */
import { describe, expect, it, jest } from '@jest/globals';

import { examStartOf } from '@/features/flashcards/deadline';

const PLANT = 'plant-anatomy-physiology';

/** A store opened over this saved value (as the kv-store holds it), or over nothing. */
function openStore(saved: unknown) {
  let store!: typeof import('../store');
  jest.isolateModules(() => {
    jest.doMock('expo-sqlite/kv-store', () => ({
      __esModule: true,
      default: {
        getItemSync: () => (saved === undefined ? null : JSON.stringify(saved)),
        setItemSync: () => {},
        removeItemSync: () => {},
      },
    }));
    // A fresh copy of the store for each saved value, so it hydrates from that value.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    store = require('../store');
  });
  return store;
}

describe('exam date default', () => {
  it('is a real date, and the plant course has one', () => {
    const { DEFAULT_SETTINGS } = openStore(undefined);
    expect(Object.keys(DEFAULT_SETTINGS.examDates)).toEqual([PLANT]);
    expect(examStartOf(DEFAULT_SETTINGS.examDates[PLANT])).not.toBeNull();
  });

  it('reaches a phone with nothing saved', () => {
    const { useSettings } = openStore(undefined);
    expect(useSettings.getState().examDates).toEqual({ [PLANT]: '2027-01-18' });
  });

  it('reaches settings saved before exam dates existed', () => {
    const { useSettings } = openStore({ state: { theme: 'dark', newCardsPerDay: 50 }, version: 2 });
    expect(useSettings.getState().examDates).toEqual({ [PLANT]: '2027-01-18' });
    expect(useSettings.getState().theme).toBe('dark');
  });

  it('leaves a date the user removed removed', () => {
    const { useSettings } = openStore({ state: { examDates: {} }, version: 3 });
    expect(useSettings.getState().examDates).toEqual({});
  });

  it('keeps a date the user changed', () => {
    const { useSettings } = openStore({ state: { examDates: { [PLANT]: '2027-02-01' } }, version: 3 });
    expect(useSettings.getState().examDates).toEqual({ [PLANT]: '2027-02-01' });
  });
});
