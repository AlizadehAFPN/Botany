/** Small reusable controls: progress bar, pill, segmented control, stepper, toggle row. */
import { useEffect } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { faDigits } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { elevation, smooth, useTheme, type ColorName } from '@/ui/theme';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { TONES, type Tone } from './tones';

export interface ProgressBarProps {
  /** 0 to 1. */
  value: number;
  color?: ColorName;
  /** A raw fill color, overriding `color` (e.g. a course color). */
  tint?: string;
  /** A raw track color (e.g. on the hero card). */
  track?: string;
  height?: number;
}

/** A rounded bar whose fill glides to its new length when the value changes. */
export function ProgressBar({ value, color = 'primary', tint, track, height = 6 }: ProgressBarProps) {
  const theme = useTheme();
  const clamped = Math.min(1, Math.max(0, value));
  const progress = useSharedValue(clamped);
  useEffect(() => {
    progress.set(withTiming(clamped, { duration: 420, easing: Easing.out(Easing.cubic) }));
  }, [clamped, progress]);
  const fill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={{ height, borderRadius: height, backgroundColor: track ?? theme.colors.surfaceMuted, overflow: 'hidden' }}>
      <Animated.View style={[{ height: '100%', borderRadius: height, backgroundColor: tint ?? theme.colors[color] }, fill]} />
    </View>
  );
}

export type PillTone = Tone;

export function Pill({ label, tone = 'neutral', icon, size = 'md' }: { label: string; tone?: PillTone; icon?: IconName; size?: 'sm' | 'md' }) {
  const theme = useTheme();
  const t = TONES[tone];
  return (
    <View style={[styles.pill, size === 'sm' && styles.pillSmall, { backgroundColor: theme.colors[t.bg] }]}>
      {icon ? <Icon name={icon} size={13} color={t.fg} /> : null}
      <AppText variant="caption" weight="semibold" color={t.fg} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

export interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
  icon?: IconName;
}

export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.segments, smooth, { backgroundColor: theme.colors.surfaceMuted }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            onPress={() => {
              if (!selected) haptics.tap();
              onChange(option.value);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={[
              styles.segment,
              smooth,
              selected && [{ backgroundColor: theme.colors.surface, borderColor: theme.colors.border }, elevation(theme, 'sm')],
            ]}>
            {option.icon ? <Icon name={option.icon} size={16} color={selected ? 'primary' : 'textMuted'} /> : null}
            <AppText variant="label" weight={selected ? 'bold' : 'medium'} color={selected ? 'text' : 'textMuted'} numberOfLines={1}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stepper({
  value,
  min,
  max,
  step = 1,
  onChange,
  format = (v) => faDigits(v),
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  const theme = useTheme();
  const round = (v: number) => Math.round(v * 100) / 100;
  const button = (icon: IconName, next: number, disabled: boolean, label: string) => (
    <Pressable
      onPress={() => {
        haptics.tap();
        onChange(round(next));
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        styles.stepperButton,
        { backgroundColor: pressed ? theme.colors.primarySoft : theme.colors.surface, opacity: disabled ? 0.35 : 1 },
        elevation(theme, 'sm'),
      ]}>
      <Icon name={icon} size={18} color="primary" />
    </Pressable>
  );
  return (
    <View style={[styles.stepper, { backgroundColor: theme.colors.surfaceMuted }]}>
      {button('remove', Math.max(min, value - step), value <= min, 'کمتر')}
      <AppText variant="body" weight="bold" style={styles.stepperValue} align="center">
        {format(value)}
      </AppText>
      {button('add', Math.min(max, value + step), value >= max, 'بیشتر')}
    </View>
  );
}

export function ToggleRow({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.toggleRow}>
      <View style={styles.flex}>
        <AppText weight="medium">{label}</AppText>
        {description ? (
          <AppText variant="caption" color="textMuted">
            {description}
          </AppText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: theme.colors.primary, false: theme.colors.borderStrong }}
        ios_backgroundColor={theme.colors.borderStrong}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  pillSmall: { paddingHorizontal: 8, paddingVertical: 1 },
  segments: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: 16 },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 38,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4, borderRadius: 999 },
  stepperButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  stepperValue: { minWidth: 50 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
