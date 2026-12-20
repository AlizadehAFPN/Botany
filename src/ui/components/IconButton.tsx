import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { elevation, useTheme, type ColorName } from '@/ui/theme';

import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';

export interface IconButtonProps {
  icon: IconName;
  /** What the button does, for screen readers: it has no visible label. */
  label: string;
  onPress?: () => void;
  onLongPress?: () => void;
  color?: ColorName;
  /** A spinner in place of the icon; the button does not respond meanwhile. */
  busy?: boolean;
  /** A small dot on the corner, in this color (something waits behind the button). */
  badge?: ColorName;
  size?: number;
}

/**
 * A round button that is only an icon, on paper of its own so it reads on the photograph:
 * the actions beside a screen's title (settings, sync) and small actions on a card's row.
 */
export function IconButton({ icon, label, onPress, onLongPress, color = 'text', busy = false, badge, size = 40 }: IconButtonProps) {
  const theme = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={busy}
      pressedScale={0.9}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy }}
      style={[
        styles.button,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        elevation(theme, 'sm'),
      ]}>
      {busy ? <ActivityIndicator size="small" color={theme.colors.primary} /> : <Icon name={icon} size={Math.round(size * 0.5)} color={color} />}
      {badge && !busy ? <View style={[styles.badge, { backgroundColor: theme.colors[badge], borderColor: theme.colors.surface }]} /> : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  badge: { position: 'absolute', top: 7, end: 7, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
});
