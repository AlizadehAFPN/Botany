import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type ColorName } from '@/ui/theme';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'tonal' | 'outline' | 'ghost' | 'danger';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: 'md' | 'lg';
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

const VARIANTS: Record<ButtonVariant, { bg: ColorName | 'transparent'; fg: ColorName; border?: ColorName }> = {
  primary: { bg: 'primary', fg: 'onPrimary' },
  tonal: { bg: 'primarySoft', fg: 'primary' },
  outline: { bg: 'transparent', fg: 'text', border: 'border' },
  ghost: { bg: 'transparent', fg: 'primary' },
  danger: { bg: 'dangerSoft', fg: 'danger' },
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled,
  loading,
  fullWidth,
  style,
  accessibilityHint,
}: ButtonProps) {
  const theme = useTheme();
  const v = VARIANTS[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        size === 'lg' ? styles.lg : styles.md,
        {
          backgroundColor: v.bg === 'transparent' ? 'transparent' : theme.colors[v.bg],
          borderColor: v.border ? theme.colors[v.border] : 'transparent',
          borderRadius: theme.radius.md,
          opacity: inactive ? 0.45 : pressed ? 0.75 : 1,
          transform: [{ scale: pressed && !inactive ? 0.98 : 1 }],
        },
        fullWidth && styles.fullWidth,
        style,
      ]}>
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator size="small" color={theme.colors[v.fg]} />
        ) : icon ? (
          <Icon name={icon} size={size === 'lg' ? 21 : 19} color={v.fg} />
        ) : null}
        <AppText variant={size === 'lg' ? 'title' : 'label'} weight="bold" color={v.fg} numberOfLines={1}>
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  md: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 8 },
  lg: { minHeight: 54, paddingHorizontal: 20, paddingVertical: 10 },
  fullWidth: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
