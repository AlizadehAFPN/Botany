import type { ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type ColorName } from '@/ui/theme';

export interface SurfaceProps {
  children: ReactNode;
  onPress?: () => void;
  padding?: number;
  tone?: ColorName;
  /** A colored bar on the start edge, e.g. a course color. */
  accent?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/** A rounded card. Pressable when `onPress` is given. */
export function Surface({ children, onPress, padding, tone = 'surface', accent, style, accessibilityLabel }: SurfaceProps) {
  const theme = useTheme();
  const base: ViewStyle = {
    backgroundColor: theme.colors[tone],
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: padding ?? theme.spacing.lg,
    overflow: 'hidden',
    ...(accent ? { borderStartWidth: 5, borderStartColor: accent } : null),
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [base, { opacity: pressed ? 0.8 : 1 }, style]}>
      {children}
    </Pressable>
  );
}
