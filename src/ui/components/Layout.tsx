/** Layout helpers: section headers, list rows, stat tiles, empty and loading states. */
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { useTheme, type ColorName } from '@/ui/theme';

import { AppText } from './AppText';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionHeader}>
      <AppText variant="title" weight="bold" style={styles.flex}>
        {title}
      </AppText>
      {action}
    </View>
  );
}

export interface ListRowProps {
  title: string;
  subtitle?: string;
  /** Content before the title (start side): an icon, a number badge… */
  leading?: ReactNode;
  /** Content after the title (end side), before the chevron. */
  trailing?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  chevron?: boolean;
  /** Detect the title's direction (for content titles that may be English). */
  bidi?: boolean;
}

export function ListRow({ title, subtitle, leading, trailing, onPress, onLongPress, chevron = !!onPress, bidi }: ListRowProps) {
  const theme = useTheme();
  const content = (
    <>
      {leading}
      <View style={styles.flex}>
        <AppText weight="medium" bidi={bidi}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="textMuted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing}
      {chevron ? <Icon name="chevron-forward" size={18} color="textFaint" /> : null}
    </>
  );
  if (!onPress && !onLongPress) return <View style={[styles.row, { paddingVertical: theme.spacing.md }]}>{content}</View>;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [styles.row, { paddingVertical: theme.spacing.md, opacity: pressed ? 0.6 : 1 }]}>
      {content}
    </Pressable>
  );
}

export function Divider() {
  const theme = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.border }} />;
}

export function StatTile({ label, value, icon, color = 'primary' }: { label: string; value: string; icon: IconName; color?: ColorName }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.stat,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius.lg },
      ]}>
      <Icon name={icon} size={20} color={color} />
      <AppText variant="headline" weight="bold">
        {value}
      </AppText>
      <AppText variant="caption" color="textMuted" numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: theme.colors.primarySoft }]}>
        <Icon name={icon} size={30} color="primary" />
      </View>
      <AppText variant="title" weight="bold" align="center">
        {title}
      </AppText>
      {message ? (
        <AppText color="textMuted" align="center">
          {message}
        </AppText>
      ) : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} style={styles.emptyAction} /> : null}
    </View>
  );
}

export function Loading() {
  const theme = useTheme();
  return (
    <View style={[styles.loading, { backgroundColor: theme.colors.background }]}>
      <ActivityIndicator color={theme.colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stat: { flex: 1, padding: 14, gap: 2, borderWidth: 1, alignItems: 'flex-start' },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 40, paddingHorizontal: 24 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  emptyAction: { marginTop: 10 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
