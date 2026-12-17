import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { I18nManager } from 'react-native';

import { useTheme, type ColorName } from '@/ui/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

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
}

export function Icon({ name, size = 22, color = 'text', tint }: IconProps) {
  const theme = useTheme();
  const mirrored = I18nManager.isRTL && DIRECTIONAL.has(String(name).replace(/-outline$/, ''));
  return (
    <Ionicons
      name={name}
      size={size}
      color={tint ?? theme.colors[color]}
      style={mirrored ? { transform: [{ scaleX: -1 }] } : undefined}
    />
  );
}
