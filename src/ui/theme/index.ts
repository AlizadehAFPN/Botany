import { useColorScheme } from 'react-native';

import { fonts, palettes, radius, spacing, typeScale, type Palette } from './tokens';

export * from './tokens';

export interface Theme {
  dark: boolean;
  colors: Palette;
  spacing: typeof spacing;
  radius: typeof radius;
  fonts: typeof fonts;
  type: typeof typeScale;
}

const themes: Record<'light' | 'dark', Theme> = {
  light: { dark: false, colors: palettes.light, spacing, radius, fonts, type: typeScale },
  dark: { dark: true, colors: palettes.dark, spacing, radius, fonts, type: typeScale },
};

/**
 * The active theme. Follows the system appearance, or the user's choice in
 * settings (applied app-wide with Appearance.setColorScheme in the root layout).
 */
export function useTheme(): Theme {
  return themes[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
