import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { alpha } from '@/ui/color';
import { smooth, useTheme, type ColorName, type TypeVariant } from '@/ui/theme';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';

/** `onHero` is the light button used on top of the green hero card. */
export type ButtonVariant = 'primary' | 'tonal' | 'outline' | 'ghost' | 'danger' | 'onHero';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  /** Put the icon after the label (for "next" arrows). */
  iconAfter?: boolean;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

const VARIANTS: Record<ButtonVariant, { bg: ColorName | 'transparent'; fg: ColorName; border?: ColorName }> = {
  primary: { bg: 'primary', fg: 'onPrimary' },
  tonal: { bg: 'primarySoft', fg: 'primary' },
  outline: { bg: 'surface', fg: 'text', border: 'borderStrong' },
  ghost: { bg: 'transparent', fg: 'primary' },
  danger: { bg: 'dangerSoft', fg: 'danger' },
  onHero: { bg: 'onHero', fg: 'heroInk' },
};

const SIZES: Record<ButtonSize, { height: number; padding: number; text: TypeVariant; icon: number; gap: number }> = {
  sm: { height: 36, padding: 14, text: 'caption', icon: 16, gap: 6 },
  md: { height: 48, padding: 20, text: 'body', icon: 19, gap: 8 },
  lg: { height: 58, padding: 24, text: 'title', icon: 21, gap: 10 },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconAfter,
  disabled,
  loading,
  fullWidth,
  style,
  accessibilityHint,
}: ButtonProps) {
  const theme = useTheme();
  const v = VARIANTS[variant];
  const s = SIZES[size];
  const inactive = disabled || loading;
  // A ghost button has no ground of its own, so on the backdrop its label turns light.
  const adaptive = variant === 'ghost';
  const glow =
    variant === 'primary' && size === 'lg' && !inactive && !theme.dark
      ? { boxShadow: `0 10px 22px ${alpha(theme.colors.primary, 0.28)}` }
      : null;
  const mark = loading ? (
    <ActivityIndicator size="small" color={theme.colors[v.fg]} />
  ) : icon ? (
    <Icon name={icon} size={s.icon} color={v.fg} adaptive={adaptive} />
  ) : null;
  return (
    <PressableScale
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={[
        styles.base,
        smooth,
        {
          minHeight: s.height,
          paddingHorizontal: s.padding,
          backgroundColor: v.bg === 'transparent' ? 'transparent' : theme.colors[v.bg],
          borderColor: v.border ? theme.colors[v.border] : 'transparent',
          borderRadius: s.height / 2,
          opacity: inactive ? 0.45 : 1,
        },
        glow,
        fullWidth && styles.fullWidth,
        style,
      ]}>
      <View style={[styles.row, { gap: s.gap }]}>
        {iconAfter ? null : mark}
        <AppText variant={s.text} weight="bold" color={v.fg} adaptive={adaptive} numberOfLines={1}>
          {label}
        </AppText>
        {iconAfter ? mark : null}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  fullWidth: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center' },
});
