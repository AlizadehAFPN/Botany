import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { I18nManager } from 'react-native';

import { useTheme, type ColorName } from '@/ui/theme';

import { sceneColor, useOnScene } from './Scene';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export type GlyphName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Icon fonts, loaded with the text fonts at launch so no icon pops in late. */
export const iconFonts = { ...Ionicons.font, ...MaterialCommunityIcons.font };

/**
 * Icons that point somewhere and must be mirrored in right-to-left layouts.
 * Media icons (play, skip) are deliberately not mirrored, as in iOS and Material.
 */
const DIRECTIONAL = new Set<string>([
  'chevron-back',
  'chevron-forward',
  'arrow-back',
  'arrow-forward',
  'arrow-back-circle',
  'arrow-forward-circle',
  'arrow-undo',
  'arrow-redo',
]);

export interface IconProps {
  name: IconName;
  size?: number;
  color?: ColorName;
  /** A raw color, overriding `color`. */
  tint?: string;
  /** For icons that may sit straight on the backdrop photograph: there `color` turns light. */
  adaptive?: boolean;
}

/** Interface icons (Ionicons). */
export function Icon({ name, size = 22, color = 'text', tint, adaptive = false }: IconProps) {
  const theme = useTheme();
  const onScene = useOnScene() && adaptive;
  const mirrored = I18nManager.isRTL && DIRECTIONAL.has(String(name).replace(/-outline$/, ''));
  return (
    <Ionicons
      name={name}
      size={size}
      color={tint ?? theme.colors[onScene ? sceneColor(color) : color]}
      style={mirrored ? { transform: [{ scaleX: -1 }] } : undefined}
    />
  );
}

export interface GlyphProps {
  name: GlyphName;
  size?: number;
  color?: ColorName;
  tint?: string;
  adaptive?: boolean;
}

/**
 * Pictorial glyphs (Material Community Icons): the sprouts, seeds, flasks and
 * tractors that give courses and study stages their face. Never mirrored.
 */
export function Glyph({ name, size = 22, color = 'text', tint, adaptive = false }: GlyphProps) {
  const theme = useTheme();
  const onScene = useOnScene() && adaptive;
  return <MaterialCommunityIcons name={name} size={size} color={tint ?? theme.colors[onScene ? sceneColor(color) : color]} />;
}
