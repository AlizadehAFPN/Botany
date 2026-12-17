import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { elevation, smooth, useTheme, type ColorName, type Elevation, type radius as radii } from '@/ui/theme';

import { PressableScale } from './PressableScale';
import { OffScene } from './Scene';

export interface SurfaceProps {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  padding?: number;
  tone?: ColorName;
  /** A colored bar on the start edge, e.g. a course color. */
  accent?: string;
  /** How far the card floats above the page. */
  elevated?: Elevation;
  radius?: keyof typeof radii;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/** A rounded card of paper, laid over the backdrop. Pressable when `onPress` is given. */
export function Surface({
  children,
  onPress,
  onLongPress,
  padding,
  tone = 'surface',
  accent,
  elevated = 'sm',
  radius = 'xl',
  style,
  accessibilityLabel,
}: SurfaceProps) {
  const theme = useTheme();
  const base: ViewStyle = {
    backgroundColor: theme.colors[tone],
    borderRadius: theme.radius[radius],
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: padding ?? theme.spacing.lg,
    overflow: 'hidden',
    ...smooth,
    ...elevation(theme, tone === 'surface' ? elevated : 'none'),
    ...(accent ? { borderStartWidth: 5, borderStartColor: accent } : null),
  };
  const content = <OffScene>{children}</OffScene>;
  if (!onPress && !onLongPress) return <View style={[base, style]}>{content}</View>;
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      pressedScale={0.985}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[base, style]}>
      {content}
    </PressableScale>
  );
}
