/**
 * The hero card: a pane of green glass in front of the forest, lit from one
 * corner, used for the one thing a screen is about (today's review, a finished
 * session). The tree shows through it. Light text on it uses the `onHero`
 * colors; `HeroChip` is the small translucent label that sits on it and on
 * course covers.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { smooth, useTheme } from '@/ui/theme';

import { AppText } from './AppText';
import { FieldPattern, type FieldPatternKind } from './FieldPattern';
import { Glyph, Icon, type GlyphName, type IconName } from './Icon';

export interface HeroCardProps {
  children: ReactNode;
  pattern?: FieldPatternKind;
  /** Varies the pattern. */
  seed?: number;
  style?: StyleProp<ViewStyle>;
}

export function HeroCard({ children, pattern = 'furrows', seed = 0, style }: HeroCardProps) {
  const theme = useTheme();
  const { heroStart, heroEnd, heroGlow, heroLine, heroEdge } = theme.colors;
  return (
    <View
      style={[
        styles.card,
        smooth,
        {
          borderRadius: theme.radius.xxl,
          borderColor: heroEdge,
          backgroundImage: `radial-gradient(circle at 8% -6%, ${heroGlow} 0%, rgba(200, 255, 120, 0) 48%), linear-gradient(160deg, ${heroStart} 0%, ${heroEnd} 100%)`,
          boxShadow: '0 18px 40px rgba(1, 22, 10, 0.34), 0 2px 6px rgba(1, 22, 10, 0.2)',
        },
        style,
      ]}>
      <FieldPattern kind={pattern} seed={seed} color={heroLine} spacing={14} />
      {children}
    </View>
  );
}

export function HeroChip({ label, icon, glyph }: { label: string; icon?: IconName; glyph?: GlyphName }) {
  const theme = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: theme.colors.heroChip }]}>
      {glyph ? <Glyph name={glyph} size={14} color="onHero" /> : icon ? <Icon name={icon} size={13} color="onHero" /> : null}
      <AppText variant="caption" weight="semibold" color="onHero">
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', padding: 22, borderWidth: 1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
});
