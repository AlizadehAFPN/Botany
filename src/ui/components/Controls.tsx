/** Small reusable controls: progress bar, pill, segmented control, stepper, toggle row. */
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { faDigits } from '@/lib/format';
import { useTheme, type ColorName } from '@/ui/theme';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export function ProgressBar({ value, color = 'primary', height = 6 }: { value: number; color?: ColorName; height?: number }) {
  const theme = useTheme();
  const clamped = Math.min(1, Math.max(0, value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={{ height, borderRadius: height, backgroundColor: theme.colors.surfaceMuted, overflow: 'hidden' }}>
      <View style={{ width: `${clamped * 100}%`, height: '100%', borderRadius: height, backgroundColor: theme.colors[color] }} />
    </View>
  );
}

export type PillTone = 'neutral' | 'primary' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'lecture';

const PILL_TONES: Record<PillTone, { bg: ColorName; fg: ColorName }> = {
  neutral: { bg: 'surfaceMuted', fg: 'textMuted' },
  primary: { bg: 'primarySoft', fg: 'primary' },
  accent: { bg: 'accentSoft', fg: 'accent' },
  success: { bg: 'successSoft', fg: 'success' },
  warning: { bg: 'warningSoft', fg: 'warning' },
  danger: { bg: 'dangerSoft', fg: 'danger' },
  info: { bg: 'infoSoft', fg: 'info' },
  lecture: { bg: 'lectureSoft', fg: 'lecture' },
};

export function Pill({ label, tone = 'neutral', icon }: { label: string; tone?: PillTone; icon?: IconName }) {
  const theme = useTheme();
  const t = PILL_TONES[tone];
  return (
    <View style={[styles.pill, { backgroundColor: theme.colors[t.bg] }]}>
      {icon ? <Icon name={icon} size={13} color={t.fg} /> : null}
      <AppText variant="caption" weight="medium" color={t.fg}>
        {label}
      </AppText>
    </View>
  );
}

export interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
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
    <View style={[styles.segments, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={[
              styles.segment,
              { borderRadius: theme.radius.sm },
              selected && { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            ]}>
            <AppText variant="label" weight={selected ? 'bold' : 'regular'} color={selected ? 'text' : 'textMuted'} numberOfLines={1}>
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
      onPress={() => onChange(round(next))}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        styles.stepperButton,
        { backgroundColor: theme.colors.surfaceMuted, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 },
      ]}>
      <Icon name={icon} size={18} color="text" />
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      {button('remove', Math.max(min, value - step), value <= min, 'کمتر')}
      <AppText variant="title" weight="bold" style={styles.stepperValue} align="center">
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
      <Switch value={value} onValueChange={onChange} trackColor={{ true: theme.colors.primary }} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  segments: { flexDirection: 'row', padding: 3, gap: 3 },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepperButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  stepperValue: { minWidth: 56 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
