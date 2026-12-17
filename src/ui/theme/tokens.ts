/**
 * Design tokens. Every color, size and font in the UI comes from here, so the
 * look of the whole app can be changed in one place.
 */

const light = {
  background: '#F7F3EC',
  surface: '#FFFFFF',
  surfaceMuted: '#EFE8DE',
  border: '#E2D8CB',
  text: '#2A231E',
  textMuted: '#6F6259',
  textFaint: '#9C8F84',
  primary: '#8A5A3B',
  primarySoft: '#F1E3D8',
  onPrimary: '#FFFFFF',
  accent: '#56774A',
  accentSoft: '#E3ECDC',
  success: '#2F8A55',
  successSoft: '#DDF1E4',
  warning: '#B97A1F',
  warningSoft: '#F7EAD2',
  danger: '#C0453A',
  dangerSoft: '#F8E0DD',
  info: '#3A73A8',
  infoSoft: '#DFEAF5',
  lecture: '#7B4FA6',
  lectureSoft: '#EEE4F7',
  codeBackground: '#F3EDE4',
  overlay: 'rgba(20, 16, 12, 0.92)',
};

export type ColorName = keyof typeof light;
export type Palette = Record<ColorName, string>;

const dark: Palette = {
  background: '#151210',
  surface: '#201B17',
  surfaceMuted: '#2A241F',
  border: '#382F28',
  text: '#F2ECE5',
  textMuted: '#B3A69A',
  textFaint: '#857A70',
  primary: '#D6A27A',
  primarySoft: '#3A2A1F',
  onPrimary: '#1B140F',
  accent: '#9BC283',
  accentSoft: '#26311F',
  success: '#6CC58E',
  successSoft: '#1D3326',
  warning: '#E6B565',
  warningSoft: '#3A2C17',
  danger: '#EF8478',
  dangerSoft: '#3D2220',
  info: '#86B6E3',
  infoSoft: '#1C2B3A',
  lecture: '#C7A6E8',
  lectureSoft: '#2E2439',
  codeBackground: '#2A241F',
  overlay: 'rgba(0, 0, 0, 0.94)',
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
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

export const fonts = {
  regular: 'Vazirmatn_400Regular',
  medium: 'Vazirmatn_500Medium',
  bold: 'Vazirmatn_700Bold',
} as const;

export type FontWeight = keyof typeof fonts;

/** Font size and line height. Persian script needs generous line height. */
export const typeScale = {
  caption: { fontSize: 12, lineHeight: 20 },
  label: { fontSize: 14, lineHeight: 22 },
  body: { fontSize: 15.5, lineHeight: 27 },
  reading: { fontSize: 17, lineHeight: 31 },
  title: { fontSize: 18, lineHeight: 29 },
  headline: { fontSize: 22, lineHeight: 35 },
  display: { fontSize: 30, lineHeight: 44 },
} as const;

export type TypeVariant = keyof typeof typeScale;

export const MAX_CONTENT_WIDTH = 720;
