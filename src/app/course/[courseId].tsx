import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { encodeScope } from '@/catalog/scope';
import type { Course } from '@/catalog/types';
import { useNow } from '@/db/queries';
import { GrowthBar } from '@/features/flashcards/components/GrowthBar';
import { RecallStats } from '@/features/flashcards/components/RecallStats';
import { useCardCounts, useGrowth, useNewCardsToday, useRecall } from '@/features/flashcards/hooks';
import { ChapterTimeline } from '@/features/library/components/ChapterTimeline';
import { CourseCover } from '@/features/library/components/CourseCover';
import { courseArt } from '@/features/library/courseArt';
import { useChapterProgress } from '@/features/reader/hooks';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { faDigits } from '@/lib/format';
import { RichContent } from '@/ui/rich/RichContent';
import {
  AppText,
  Button,
  Columns,
  Divider,
  EmptyState,
  HeroChip,
  ProgressBar,
  scaled,
  Screen,
  SectionHeader,
  Surface,
  useLayout,
  useTheme,
} from '@/ui';

export default function CourseScreen() {
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  const course = catalog.course(courseId);
  const now = useNow();
  const theme = useTheme();
  const layout = useLayout();
  const progress = useChapterProgress();

  if (!course) {
    return (
      <Screen bottomInset>
        <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} tone="neutral" />
      </Screen>
    );
  }

  const art = courseArt(course);
  const tint = theme.dark ? art.onDark : art.onLight;
  const parts = catalog.partsOf(course.id);
  const read = course.chapterIds.filter((id) => progress.data?.get(id)?.completedAt != null);
  // The next chapter to read: the first one not marked as read.
  const nextId = progress.data ? course.chapterIds.find((id) => !read.includes(id)) : undefined;

  // On a wide window the course (cover, actions, progress) stands beside its chapters.
  return (
    <Screen bottomInset width={layout.size === 'expanded' ? 'wide' : 'reading'}>
      <Stack.Screen options={{ title: '' }} />
      <Columns
        weights={[5, 6]}
        lead={
          <>
            <Cover course={course} read={read.length} />
            <Actions course={course} now={now} />
            <Growth course={course} now={now} tint={tint} />

            {course.description.length > 0 ? (
              <>
                <SectionHeader title={t.library.about} />
                <Surface>
                  <RichContent blocks={course.description} compact />
                </Surface>
              </>
            ) : null}
          </>
        }>
        {parts.map((part, p) => (
          <View key={part.title ?? p} style={styles.part}>
            <SectionHeader
              title={part.title ?? t.library.chaptersHeader}
              subtitle={part.title ? t.common.chapters(part.chapters.length) : undefined}
            />
            <ChapterTimeline chapters={part.chapters} now={now} tint={tint} nextId={nextId} />
          </View>
        ))}
      </Columns>
    </Screen>
  );
}

function Cover({ course, read }: { course: Course; read: number }) {
  const theme = useTheme();
  const layout = useLayout();
  const total = course.chapterIds.length;
  const cards = catalog.cardsIn(course.chapterIds).length;
  const stats = [
    { label: t.library.stats.chapters, value: faDigits(total) },
    { label: t.library.stats.cards, value: faDigits(cards) },
    { label: t.library.stats.read, value: t.common.of(read, total) },
  ];
  return (
    <CourseCover
      course={course}
      radius={theme.radius.xxl}
      watermark={170}
      style={[styles.cover, theme.dark ? null : styles.coverShadow]}>
      <HeroChip label={t.courseKind[course.kind]} glyph={course.kind === 'book' ? 'book-open-page-variant' : 'school'} />
      <View style={styles.titles}>
        <AppText
          variant="display"
          weight="extrabold"
          color="onHero"
          bidi
          accessibilityRole="header"
          style={{ fontSize: scaled(layout, 29), lineHeight: scaled(layout, 46) }}>
          {course.title}
        </AppText>
        {course.subtitle ? (
          <AppText color="onHeroMuted" bidi>
            {course.subtitle}
          </AppText>
        ) : null}
        {course.source ? (
          <AppText variant="caption" color="onHeroMuted">
            {`${t.library.source}: ${course.source}`}
          </AppText>
        ) : null}
      </View>
      <ProgressBar value={total ? read / total : 0} tint={theme.colors.onHero} track="rgba(255, 255, 255, 0.2)" height={5} />
      <View style={styles.stats}>
        {stats.map((stat, i) => (
          <View key={stat.label} style={[styles.stat, i > 0 && { borderStartWidth: 1, borderStartColor: 'rgba(255, 255, 255, 0.16)' }]}>
            <AppText variant="title" weight="extrabold" color="onHero">
              {stat.value}
            </AppText>
            <AppText variant="caption" color="onHeroMuted">
              {stat.label}
            </AppText>
          </View>
        ))}
      </View>
    </CourseCover>
  );
}

function Actions({ course, now }: { course: Course; now: number }) {
  const layout = useLayout();
  const counts = useCardCounts(course.chapterIds, now);
  const fresh = useNewCardsToday(course.chapterIds, now) ?? 0;
  if (!counts || counts.total === 0) return null;
  const scope = encodeScope({ type: 'course', id: course.id });
  const waiting = counts.due + fresh;
  // One wide column on a tablet held upright: the buttons share a row instead of each spanning it.
  const row = layout.size === 'medium';
  const review = (
    <Button
      label={waiting > 0 ? t.library.reviewCount(waiting) : t.library.reviewCourse}
      icon="play"
      size="lg"
      onPress={() => router.push({ pathname: '/review', params: { scope, mode: 'due' } })}
      style={row ? styles.lead : undefined}
    />
  );
  const others = (
    <>
      <Button
        label={t.library.practiceCourse}
        icon="shuffle"
        variant="tonal"
        size={row ? 'lg' : 'md'}
        onPress={() => router.push({ pathname: '/review', params: { scope, mode: 'all' } })}
        style={styles.flex}
      />
      {features.exams ? (
        <Button
          label={t.library.examCourse}
          icon="checkbox"
          variant="outline"
          size={row ? 'lg' : 'md'}
          onPress={() => router.push({ pathname: '/exam/new', params: { scope } })}
          style={styles.flex}
        />
      ) : null}
    </>
  );
  if (row) {
    return (
      <View style={styles.actionRow}>
        {review}
        {others}
      </View>
    );
  }
  return (
    <View style={styles.actions}>
      {review}
      <View style={styles.actionRow}>{others}</View>
    </View>
  );
}

function Growth({ course, now, tint }: { course: Course; now: number; tint: string }) {
  const growth = useGrowth(course.chapterIds);
  const recall = useRecall(course.chapterIds, now);
  if (!growth || growth.total === 0) return null;
  return (
    <Surface style={styles.growth}>
      <AppText weight="bold">{t.growth.title}</AppText>
      <GrowthBar counts={growth} tint={tint} />
      {recall && recall.seenAverage !== null ? (
        <>
          <Divider />
          <RecallStats estimate={recall} tint={tint} />
        </>
      ) : null}
    </Surface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lead: { flex: 1.5 },
  cover: { padding: 22, gap: 16 },
  coverShadow: { boxShadow: '0 18px 36px rgba(20, 40, 28, 0.2), 0 2px 6px rgba(20, 40, 28, 0.1)' },
  titles: { gap: 2, marginTop: 26 },
  stats: { flexDirection: 'row' },
  stat: { flex: 1, paddingHorizontal: 12 },
  actions: { gap: 10 },
  actionRow: { flexDirection: 'row', gap: 10 },
  growth: { gap: 12 },
  part: { gap: 10 },
});
