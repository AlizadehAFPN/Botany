/**
 * What a book carried between the shelf and its own page shares with every view that shows it
 * on the way (see components/BookOpening): which book is out, and how far each movement has got.
 *
 * Three views draw that one journey: the shelf's screen (its forest closing over the shelf, and
 * the top of the book's page coming in over it), the book itself, flown above every screen, and
 * the book's page, whose paper rises into place once it is there. Each reads the same values, so
 * whichever is on top, the scene is the same.
 */
import { useState, useSyncExternalStore } from 'react';
import { makeMutable } from 'react-native-reanimated';

import type { GlyphName } from '@/ui';

import type { Volume } from './shelf';

/** Where something stands in the window. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A book off its shelf. */
export interface Flight {
  volume: Volume;
  glyph: GlyphName;
  /** The ribbon it wears on the shelf (cards waiting in it today). */
  ribbon: number;
  /** How large it stands on the shelf. */
  shelf: { width: number; height: number };
}

let current: Flight | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getFlight(): Flight | null {
  return current;
}

export function setFlight(next: Flight | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

/** The book that is off its shelf, if one is. */
export function useFlight(): Flight | null {
  return useSyncExternalStore(subscribe, getFlight, getFlight);
}

/** Each movement from 0 to 1, and the two places the book goes between. */
export const scene = {
  /** The forest closing over the shelf. */
  veil: makeMutable(0),
  /** The book on its way: 0 on the shelf, 1 in its place at the top of its page. */
  flight: makeMutable(0),
  /** 1 while the flown book is what shows; 0 once the page's own cover stands where it landed. */
  aloft: makeMutable(0),
  /** The book's name, beside it on its page. */
  titles: makeMutable(1),
  /** The page's paper, risen into place. */
  sheet: makeMutable(1),
  /** Its place on the shelf, and on its page. */
  from: makeMutable<Rect>({ x: 0, y: 0, width: 1, height: 1 }),
  to: makeMutable<Rect>({ x: 0, y: 0, width: 1, height: 1 }),
};

const stayListeners = new Set<() => void>();

/** The shelf that has a book out listens for its page being kept after all (a swipe back given up halfway). */
export function listenPageStays(listener: () => void): () => void {
  stayListeners.add(listener);
  return () => {
    stayListeners.delete(listener);
  };
}

/** Said by the book's page: a swipe back was given up, so it stays. */
export function pageStays() {
  stayListeners.forEach((listener) => listener());
}

/**
 * Whether this view of a book's page was made while that book was on its way, so it takes part
 * in the journey (the same for the whole life of the view: a page opened any other way is never
 * affected, whatever the shelf does later).
 */
export function useInFlight(volumeId: string): boolean {
  const [inFlight] = useState(() => current?.volume.id === volumeId);
  return inFlight;
}
