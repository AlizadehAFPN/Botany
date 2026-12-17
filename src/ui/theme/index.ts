import { useColorScheme, type ViewStyle } from 'react-native';

import { alpha } from '@/ui/color';
import { useLayout } from '@/ui/layout';

import { fonts, palettes, radius, roomyTypeScale, spacing, typeScale, type Palette, type TypeScale } from './tokens';

export * from './tokens';

export interface Theme {
  dark: boolean;
  colors: Palette;
  spacing: typeof spacing;
  radius: typeof radius;
  fonts: typeof fonts;
  /** The type scale for this window: a little larger on a tablet than on a phone. */
  type: TypeScale;
}

const theme = (dark: boolean, type: TypeScale): Theme => ({ dark, colors: dark ? palettes.dark : palettes.light, spacing, radius, fonts, type });

const themes = {
  light: { compact: theme(false, typeScale), roomy: theme(false, roomyTypeScale) },
  dark: { compact: theme(true, typeScale), roomy: theme(true, roomyTypeScale) },
};

/**
 * The active theme. Its colors follow the system appearance, or the user's choice in
 * settings (applied app-wide with Appearance.setColorScheme in the root layout);
 * its type scale follows the size of the window.
 */
export function useTheme(): Theme {
  const { roomy } = useLayout();
  return themes[useColorScheme() === 'dark' ? 'dark' : 'light'][roomy ? 'roomy' : 'compact'];
}

export type Elevation = 'none' | 'sm' | 'md' | 'lg';

/**
 * A soft, layered shadow. In the dark theme shadows cannot be seen, so cards
 * are told apart by their border instead and this returns nothing.
 */
export function elevation(theme: Theme, level: Elevation): ViewStyle {
  if (theme.dark || level === 'none') return {};
  const c = theme.colors.shadow;
  switch (level) {
    case 'sm':
      return { boxShadow: `0 1px 2px ${alpha(c, 0.04)}, 0 4px 14px ${alpha(c, 0.05)}` };
    case 'md':
      return { boxShadow: `0 1px 2px ${alpha(c, 0.05)}, 0 10px 28px ${alpha(c, 0.08)}` };
    case 'lg':
      return { boxShadow: `0 2px 6px ${alpha(c, 0.06)}, 0 22px 48px ${alpha(c, 0.13)}` };
  }
}

/** Apple's continuous ("squircle") corners; ignored where not supported. */
export const smooth: ViewStyle = { borderCurve: 'continuous' };
