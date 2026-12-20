import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Course } from '@/catalog/types';
import { AppText, FieldPattern, Glyph, smooth } from '@/ui';

import { courseArt } from '../courseArt';

type CourseFace = Pick<Course, 'id' | 'title' | 'kind' | 'color'>;

export interface CourseCoverProps {
  course: CourseFace;
  children?: ReactNode;
  radius?: number;
  /** Size of the large faded glyph in the corner. */
  watermark?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * The cover of a course: its color as a field seen from above, lit from one
 * corner, with the course's glyph faded into the far corner. Text placed on it
 * uses the `onHero` colors.
 */
export function CourseCover({ course, children, radius = 0, watermark = 128, style }: CourseCoverProps) {
  const art = courseArt(course);
  return (
    <View
      style={[
        styles.cover,
        smooth,
        {
          borderRadius: radius,
          backgroundColor: art.deep,
          backgroundImage: `radial-gradient(circle at 6% -10%, rgba(255, 232, 160, 0.4) 0%, rgba(255, 232, 160, 0) 52%), linear-gradient(150deg, ${art.light} 0%, ${art.deep} 100%)`,
        },
        style,
      ]}>
      <FieldPattern kind={art.pattern} seed={art.seed} color="rgba(255, 255, 255, 0.1)" spacing={13} />
      <View pointerEvents="none" style={[styles.watermark, { end: -watermark * 0.05, bottom: -watermark * 0.13 }]}>
        <Glyph name={art.glyph} size={watermark} tint="rgba(255, 255, 255, 0.15)" />
      </View>
      {children}
    </View>
  );
}

/** A row of figures along the foot of a cover (chapters, cards, read), split by faint rules. */
export function CoverStats({ stats }: { stats: readonly { label: string; value: string }[] }) {
  return (
    <View style={styles.stats}>
      {stats.map((stat, i) => (
        <View key={stat.label} style={[styles.stat, i > 0 && styles.statRule]}>
          <AppText variant="title" weight="extrabold" color="onHero">
            {stat.value}
          </AppText>
          <AppText variant="caption" color="onHeroMuted">
            {stat.label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** The course as a small square mark: its color, a hint of field and its glyph. */
export function CourseEmblem({ course, size = 46 }: { course: CourseFace; size?: number }) {
  const art = courseArt(course);
  return (
    <View
      style={[
        styles.emblem,
        smooth,
        {
          width: size,
          height: size,
          borderRadius: size * 0.3,
          backgroundColor: art.deep,
          backgroundImage: `linear-gradient(150deg, ${art.light} 0%, ${art.deep} 100%)`,
        },
      ]}>
      <FieldPattern kind="rings" seed={art.seed} color="rgba(255, 255, 255, 0.13)" spacing={3} />
      <Glyph name={art.glyph} size={Math.round(size * 0.54)} tint="#FFFFFF" />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { overflow: 'hidden' },
  watermark: { position: 'absolute', transform: [{ rotate: '-10deg' }] },
  emblem: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row' },
  stat: { flex: 1, paddingHorizontal: 12 },
  statRule: { borderStartWidth: 1, borderStartColor: 'rgba(255, 255, 255, 0.16)' },
});
