/** Layout helpers: section headers, list rows, stat tiles, empty and loading states. */
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { alpha } from '@/ui/color';
import { elevation, smooth, useTheme } from '@/ui/theme';
import { CONTENT_WIDTH } from '@/ui/theme/tokens';

import { AppText } from './AppText';
import { Button } from './Button';
import { FieldPattern } from './FieldPattern';
import { Glyph, Icon, type GlyphName, type IconName } from './Icon';
import { IconTile } from './IconTile';
import { PressableScale } from './PressableScale';
import { useOnScene } from './Scene';
import { Surface } from './Surface';
import { TONES, type Tone } from './tones';

export function SectionHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  const theme = useTheme();
  const mark = useOnScene() ? theme.colors.onSceneAccent : theme.colors.primary;
  return (
    <View style={[styles.sectionHeader, subtitle ? styles.sectionHeaderTop : null]}>
      {/* A small leaf: the mark that opens every section. */}
      <View style={[styles.sectionMark, subtitle ? styles.sectionMarkTop : null, { backgroundColor: mark }]} />
      <View style={styles.flex}>
        <AppText variant="title" weight="bold" adaptive accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="textMuted" adaptive>
            {subtitle}
          </AppText>
        ) : null}
      </View>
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
        <AppText weight="semibold" bidi={bidi}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="textMuted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing}
      {chevron ? <Icon name="chevron-forward" size={17} color="textFaint" /> : null}
    </>
  );
  if (!onPress && !onLongPress) return <View style={[styles.row, { paddingVertical: theme.spacing.md }]}>{content}</View>;
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      pressedScale={0.985}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[styles.row, { paddingVertical: theme.spacing.md }]}>
      {content}
    </PressableScale>
  );
}

export function Divider() {
  const theme = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.colors.border }} />;
}

/** A pause between two parts of a page: a leaf between two fading lines. */
export function Ornament() {
  const theme = useTheme();
  const line = useOnScene() ? theme.colors.onScene : theme.colors.borderStrong;
  return (
    <View style={styles.ornament}>
      <View style={[styles.ornamentLine, { backgroundImage: `linear-gradient(to left, ${alpha(line, 0.7)}, ${alpha(line, 0)})` }]} />
      <View style={[styles.sectionMark, { backgroundColor: theme.colors.accentBright }]} />
      <View style={[styles.ornamentLine, { backgroundImage: `linear-gradient(to right, ${alpha(line, 0.7)}, ${alpha(line, 0)})` }]} />
    </View>
  );
}

export interface StatTileProps {
  label: string;
  value: string;
  icon?: IconName;
  glyph?: GlyphName;
  tone?: Tone;
  /** A short line under the label. */
  note?: string;
}

/** One number with its label: the building block of the dashboard and result screens. */
export function StatTile({ label, value, icon, glyph, tone = 'primary', note }: StatTileProps) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.stat,
        smooth,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius.lg },
        elevation(theme, 'sm'),
      ]}>
      <IconTile icon={icon} glyph={glyph} tone={tone} size={34} />
      <AppText variant="headline" weight="extrabold" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
      <AppText variant="caption" weight="medium" color="textMuted" numberOfLines={1}>
        {label}
      </AppText>
      {note ? (
        <AppText variant="caption" color={TONES[tone].fg} numberOfLines={1}>
          {note}
        </AppText>
      ) : null}
    </View>
  );
}

export function EmptyState({
  icon,
  glyph,
  title,
  message,
  actionLabel,
  onAction,
  tone = 'primary',
  fill = false,
}: {
  icon?: IconName;
  glyph?: GlyphName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: Tone;
  /** Among other cards of a column: as wide as they are, instead of only as wide as a short message needs. */
  fill?: boolean;
}) {
  const theme = useTheme();
  const onScene = useOnScene();
  const t = TONES[tone];
  const fg = theme.colors[t.fg];
  const body = (
    <View style={styles.empty}>
      {/* The mark sits in the middle of a small round field. */}
      <View style={[styles.emptyArt, { backgroundColor: theme.colors[t.bg] }]}>
        <FieldPattern kind="rings" color={alpha(fg, theme.dark ? 0.18 : 0.14)} spacing={8} origin="50% 50%" />
        <View style={[styles.emptyCore, { backgroundColor: theme.colors.surface }, elevation(theme, 'md')]}>
          {glyph ? <Glyph name={glyph} size={34} tint={fg} /> : icon ? <Icon name={icon} size={32} tint={fg} /> : null}
        </View>
      </View>
      <AppText variant="headline" weight="extrabold" align="center" adaptive>
        {title}
      </AppText>
      {message ? (
        <AppText color="textMuted" align="center" adaptive>
          {message}
        </AppText>
      ) : null}
      {actionLabel && onAction ? <Button label={actionLabel} variant="tonal" onPress={onAction} style={styles.emptyAction} /> : null}
    </View>
  );
  // Straight on the photograph the message would be lost among the leaves: there it gets a card of its own,
  // no wider than a short message needs, in the middle of whatever column it is in.
  return onScene ? (
    <Surface radius={fill ? 'xl' : 'xxl'} style={fill ? null : styles.emptyCard}>
      {body}
    </Surface>
  ) : (
    body
  );
}

export function Loading() {
  const theme = useTheme();
  return (
    <View style={[styles.loading, { backgroundColor: theme.colors.sceneShade }]}>
      <ActivityIndicator color={theme.colors.onSceneAccent} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  // With a subtitle the leaf stays on the title's line instead of drifting between the two.
  sectionHeaderTop: { alignItems: 'flex-start' },
  sectionMarkTop: { marginTop: 9 },
  // A leaf: a square rounded on two opposite corners.
  sectionMark: {
    width: 12,
    height: 12,
    borderTopStartRadius: 10,
    borderBottomEndRadius: 10,
    borderTopEndRadius: 2,
    borderBottomStartRadius: 2,
  },
  ornament: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 8, direction: 'ltr' },
  ornamentLine: { flex: 1, height: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stat: { flex: 1, padding: 14, gap: 2, borderWidth: 1, alignItems: 'flex-start' },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 36, paddingHorizontal: 20 },
  emptyCard: { width: '100%', maxWidth: CONTENT_WIDTH.narrow, alignSelf: 'center' },
  emptyArt: {
    width: 132,
    height: 132,
    borderRadius: 66,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyCore: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  emptyAction: { marginTop: 14 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
