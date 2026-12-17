/**
 * Design tokens. Every color, size and font in the UI comes from here, so the
 * look of the whole app can be changed in one place.
 *
 * The look is "the forest": every screen sits in front of a photograph of an old
 * moss-covered tree (see ui/components/Scene.tsx). Cards are clean paper laid over
 * it, actions are the vivid green of new leaves, and sunlight gold marks the
 * highlights. The dark theme is the same forest at dusk.
 */

const light = {
  /** The page, where it is solid: reading sheets, modals, the launch screen. */
  background: '#F5F8F0',
  /** Cards. */
  surface: '#FEFFFB',
  surfaceMuted: '#EBF2E4',
  border: '#DFE9D6',
  borderStrong: '#C3D3B8',

  text: '#14241A',
  textMuted: '#526356',
  textFaint: '#839486',

  /** Leaf green: buttons, links, progress. */
  primary: '#0A8A43',
  primaryStrong: '#066B33',
  primarySoft: '#D5F3DC',
  onPrimary: '#FAFFF6',

  /** Sunlight gold: highlights, streaks, the sun. */
  accent: '#96690A',
  accentBright: '#EDB33F',
  accentSoft: '#F8ECC9',

  /** Clay: a warm second voice for illustrations and course art. */
  clay: '#A8553A',
  claySoft: '#F5E1D8',

  success: '#1F8A4C',
  successSoft: '#D9F2E0',
  warning: '#A96B12',
  warningSoft: '#F8EACB',
  danger: '#B8463A',
  dangerSoft: '#F8DFD9',
  info: '#2A6C8C',
  infoSoft: '#DBEBF2',
  lecture: '#7A4E9E',
  lectureSoft: '#EEE4F6',

  codeBackground: '#EBF2E4',
  overlay: 'rgba(8, 20, 12, 0.92)',

  /** The hero card: a pane of green glass in front of the forest. */
  heroStart: 'rgba(14, 150, 72, 0.86)',
  heroEnd: 'rgba(3, 48, 24, 0.84)',
  heroGlow: 'rgba(214, 255, 122, 0.34)',
  heroEdge: 'rgba(255, 255, 255, 0.26)',
  onHero: '#FBFFF4',
  onHeroMuted: 'rgba(251, 255, 244, 0.78)',
  heroLine: 'rgba(251, 255, 244, 0.09)',
  heroChip: 'rgba(251, 255, 244, 0.16)',
  /** The solid green under a light button on the hero card. */
  heroInk: '#06461F',

  /** Text and marks that sit straight on the photograph. */
  onScene: '#FCFFF5',
  onSceneMuted: 'rgba(252, 255, 245, 0.84)',
  onSceneAccent: '#C9F78A',
  /** The deep green laid over the photograph where it must recede: under titles, behind footers. */
  sceneShade: '#03200F',
  sceneTrack: 'rgba(252, 255, 245, 0.36)',

  /** Shadow tint (a dark green rather than black, so shadows belong to the forest). */
  shadow: '#0B2A16',
};

export type ColorName = keyof typeof light;
export type Palette = Record<ColorName, string>;

const dark: Palette = {
  background: '#07120C',
  surface: '#0E1B14',
  surfaceMuted: '#17281E',
  border: '#1F3327',
  borderStrong: '#2F4B3B',

  text: '#EAF3E8',
  textMuted: '#A3B5A6',
  textFaint: '#6B7F70',

  primary: '#45DB80',
  primaryStrong: '#7BEBA6',
  primarySoft: '#113A22',
  onPrimary: '#03200E',

  accent: '#EDBE66',
  accentBright: '#EDBE66',
  accentSoft: '#372B12',

  clay: '#E29A7E',
  claySoft: '#3A2219',

  success: '#5FD38C',
  successSoft: '#123222',
  warning: '#E6B45E',
  warningSoft: '#382B11',
  danger: '#EF8A7C',
  dangerSoft: '#3D1F1B',
  info: '#80BFDD',
  infoSoft: '#15303D',
  lecture: '#C7A7E6',
  lectureSoft: '#2B2237',

  codeBackground: '#17281E',
  overlay: 'rgba(0, 0, 0, 0.94)',

  heroStart: 'rgba(16, 120, 62, 0.74)',
  heroEnd: 'rgba(2, 26, 14, 0.82)',
  heroGlow: 'rgba(160, 255, 150, 0.22)',
  heroEdge: 'rgba(190, 255, 210, 0.2)',
  onHero: '#F4FBEF',
  onHeroMuted: 'rgba(244, 251, 239, 0.76)',
  heroLine: 'rgba(244, 251, 239, 0.07)',
  heroChip: 'rgba(244, 251, 239, 0.13)',
  heroInk: '#05391B',

  onScene: '#F4FBEF',
  onSceneMuted: 'rgba(244, 251, 239, 0.8)',
  onSceneAccent: '#9DF0A8',
  sceneShade: '#010D06',
  sceneTrack: 'rgba(244, 251, 239, 0.26)',

  shadow: '#000000',
};

export const palettes = { light, dark } as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  xxl: 32,
  pill: 999,
} as const;

export const fonts = {
  regular: 'Vazirmatn_400Regular',
  medium: 'Vazirmatn_500Medium',
  semibold: 'Vazirmatn_600SemiBold',
  bold: 'Vazirmatn_700Bold',
  extrabold: 'Vazirmatn_800ExtraBold',
} as const;

export type FontWeight = keyof typeof fonts;

/** Font size and line height. Persian script needs generous line height. */
export const typeScale = {
  caption: { fontSize: 12.5, lineHeight: 20 },
  label: { fontSize: 14, lineHeight: 22 },
  body: { fontSize: 15.5, lineHeight: 27 },
  reading: { fontSize: 17, lineHeight: 31 },
  title: { fontSize: 18, lineHeight: 30 },
  headline: { fontSize: 23, lineHeight: 37 },
  display: { fontSize: 33, lineHeight: 50 },
  /** Big numbers on the hero card and results. */
  hero: { fontSize: 48, lineHeight: 64 },
} as const;

export type TypeVariant = keyof typeof typeScale;

export type TypeScale = Record<TypeVariant, { fontSize: number; lineHeight: number }>;

/**
 * The same scale for a tablet's window. A tablet is read from further away, so its
 * type is a little larger (see ROOMY_SCALE), set on whole and half points. Only a
 * little: a tablet shows more, not bigger.
 */
export const roomyTypeScale: TypeScale = {
  caption: { fontSize: 13.5, lineHeight: 22 },
  label: { fontSize: 15, lineHeight: 24 },
  body: { fontSize: 16.5, lineHeight: 29 },
  reading: { fontSize: 18.5, lineHeight: 34 },
  title: { fontSize: 19.5, lineHeight: 32 },
  headline: { fontSize: 25, lineHeight: 40 },
  display: { fontSize: 35.5, lineHeight: 54 },
  hero: { fontSize: 52, lineHeight: 69 },
};

/**
 * How wide the app's window is: a phone, a small tablet held upright, or anything
 * with room for two columns. See ui/layout.tsx, which turns it into a layout.
 */
export type WindowSize = 'compact' | 'medium' | 'expanded';

/** The window widths at which the next size starts. */
export const BREAKPOINTS = { medium: 600, expanded: 900 } as const;

/**
 * How wide a screen's content may grow before it stops and stays centred:
 * `narrow` for one card (a flashcard), `reading` for text and forms,
 * `wide` for screens laid out in columns.
 */
export const CONTENT_WIDTH = { narrow: 640, reading: 720, wide: 1120 } as const;

export type ContentWidth = keyof typeof CONTENT_WIDTH;

/** Horizontal padding of every screen. */
export const SCREEN_PADDING: Record<WindowSize, number> = { compact: 20, medium: 28, expanded: 32 };

/** Space between the cards of a screen, and between two columns. */
export const CARD_GAP: Record<WindowSize, number> = { compact: 16, medium: 18, expanded: 20 };
export const COLUMN_GAP: Record<WindowSize, number> = { compact: 16, medium: 20, expanded: 24 };

/**
 * How much larger than on a phone the type is on a tablet (roomyTypeScale), and
 * with it the few boxes and marks that are sized around a line of text.
 */
export const ROOMY_SCALE = 1.08;
