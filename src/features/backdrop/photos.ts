/**
 * The forests behind the app: real photographs, each developed for the light
 * theme (by day) and the dark one (at dusk), with a small thumbnail for Settings.
 * Each comes framed twice: tall for a phone, and 3:4 for a tablet. An upright
 * tablet shows the 3:4 picture whole; on its side it shows a band of it, and
 * `focus` says which (0 the top, 1 the bottom, the middle if not given). `shade`
 * deepens the shade under the titles where the sky is bright.
 * scripts/brand/backdrop.swift makes the files and lists where each picture comes from.
 *
 * To add one: add it to that script and run it, then add its id here and its name
 * to `backdrops` in src/i18n/fa.ts.
 */
import type { ScenePhoto } from '@/ui';

export const BACKDROP_IDS = [
  'mossy-tree',
  'sunbeams',
  'sunlit',
  'fern',
  'mossy-grove',
  'misty',
  'boughs',
  'beech',
  'dappled',
] as const;

export type BackdropId = (typeof BACKDROP_IDS)[number];

export interface BackdropPhoto extends ScenePhoto {
  id: BackdropId;
  thumb: number;
}

// Metro needs each file named in full, so the list cannot be built from the ids.
const FILES: Record<BackdropId, Omit<BackdropPhoto, 'id'>> = {
  'mossy-tree': {
    light: require('@/assets/images/backdrops/mossy-tree-light.jpg'),
    dark: require('@/assets/images/backdrops/mossy-tree-dark.jpg'),
    thumb: require('@/assets/images/backdrops/mossy-tree-thumb.jpg'),
    tablet: {
      light: require('@/assets/images/backdrops/mossy-tree-tablet-light.jpg'),
      dark: require('@/assets/images/backdrops/mossy-tree-tablet-dark.jpg'),
      focus: 0.4,
    },
  },
  sunbeams: {
    light: require('@/assets/images/backdrops/sunbeams-light.jpg'),
    dark: require('@/assets/images/backdrops/sunbeams-dark.jpg'),
    thumb: require('@/assets/images/backdrops/sunbeams-thumb.jpg'),
    tablet: {
      light: require('@/assets/images/backdrops/sunbeams-tablet-light.jpg'),
      dark: require('@/assets/images/backdrops/sunbeams-tablet-dark.jpg'),
      focus: 0.45, shade: 1.25,
    },
  },
  sunlit: {
    light: require('@/assets/images/backdrops/sunlit-light.jpg'),
    dark: require('@/assets/images/backdrops/sunlit-dark.jpg'),
    thumb: require('@/assets/images/backdrops/sunlit-thumb.jpg'),
    tablet: {
      light: require('@/assets/images/backdrops/sunlit-tablet-light.jpg'),
      dark: require('@/assets/images/backdrops/sunlit-tablet-dark.jpg'),
      focus: 0.55, shade: 1.35,
    },
  },
  fern: {
    light: require('@/assets/images/backdrops/fern-light.jpg'),
    dark: require('@/assets/images/backdrops/fern-dark.jpg'),
    thumb: require('@/assets/images/backdrops/fern-thumb.jpg'),
    tablet: {
      light: require('@/assets/images/backdrops/fern-tablet-light.jpg'),
      dark: require('@/assets/images/backdrops/fern-tablet-dark.jpg'),
    },
  },
  'mossy-grove': {
    light: require('@/assets/images/backdrops/mossy-grove-light.jpg'),
    dark: require('@/assets/images/backdrops/mossy-grove-dark.jpg'),
    thumb: require('@/assets/images/backdrops/mossy-grove-thumb.jpg'),
    tablet: {
      light: require('@/assets/images/backdrops/mossy-grove-tablet-light.jpg'),
      dark: require('@/assets/images/backdrops/mossy-grove-tablet-dark.jpg'),
    },
  },
  misty: {
    light: require('@/assets/images/backdrops/misty-light.jpg'),
    dark: require('@/assets/images/backdrops/misty-dark.jpg'),
    thumb: require('@/assets/images/backdrops/misty-thumb.jpg'),
    tablet: {
      light: require('@/assets/images/backdrops/misty-tablet-light.jpg'),
      dark: require('@/assets/images/backdrops/misty-tablet-dark.jpg'),
      focus: 0.35, shade: 1.3,
    },
  },
  boughs: {
    light: require('@/assets/images/backdrops/boughs-light.jpg'),
    dark: require('@/assets/images/backdrops/boughs-dark.jpg'),
    thumb: require('@/assets/images/backdrops/boughs-thumb.jpg'),
    tablet: {
      light: require('@/assets/images/backdrops/boughs-tablet-light.jpg'),
      dark: require('@/assets/images/backdrops/boughs-tablet-dark.jpg'),
      focus: 0.4,
    },
  },
  beech: {
    light: require('@/assets/images/backdrops/beech-light.jpg'),
    dark: require('@/assets/images/backdrops/beech-dark.jpg'),
    thumb: require('@/assets/images/backdrops/beech-thumb.jpg'),
    tablet: {
      light: require('@/assets/images/backdrops/beech-tablet-light.jpg'),
      dark: require('@/assets/images/backdrops/beech-tablet-dark.jpg'),
    },
  },
  dappled: {
    light: require('@/assets/images/backdrops/dappled-light.jpg'),
    dark: require('@/assets/images/backdrops/dappled-dark.jpg'),
    thumb: require('@/assets/images/backdrops/dappled-thumb.jpg'),
    tablet: {
      light: require('@/assets/images/backdrops/dappled-tablet-light.jpg'),
      dark: require('@/assets/images/backdrops/dappled-tablet-dark.jpg'),
      focus: 0.6,
    },
  },
};

export const BACKDROPS: readonly BackdropPhoto[] = BACKDROP_IDS.map((id) => ({ id, ...FILES[id] }));
