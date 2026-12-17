import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { catalog } from '@/catalog/catalog';
import { chapterLabel } from '@/catalog/labels';
import { encodeScope } from '@/catalog/scope';
import { useNow } from '@/db/queries';
import { useCardCounts, useNewCardsToday, useRecall } from '@/features/flashcards/hooks';
import { courseArt } from '@/features/library/courseArt';
import { defaultExamConfig, useCreateExam } from '@/features/quiz/hooks';
import { useChapterProgress, useMarkChapterOpened, useSetChapterCompleted } from '@/features/reader/hooks';
import { readingMinutes } from '@/features/reader/readingTime';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { faPercent } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useSettings } from '@/settings/store';
import { alpha } from '@/ui/color';
import { RichContent } from '@/ui/rich/RichContent';
import {
  AppText,
  Button,
  EmptyState,
  Icon,
  Ornament,
  Pill,
  columnWidth,
  Screen,
  Sheet,
  Surface,
  useHeaderInset,
  useLayout,
  useTheme,
  type IconName,
} from '@/ui';

export default function ChapterScreen() {
  const { chapterId } = useLocalSearchParams<{ chapterId: string }>();
  const chapter = catalog.chapter(chapterId);
  const course = chapter ? catalog.course(chapter.courseId) : undefined;
  const part = chapter ? catalog.partOf(chapter.id) : undefined;
  const theme = useTheme();
  const textScale = useSettings((s) => s.textScale);
  const now = useNow();
  const counts = useCardCounts(chapter ? [chapter.id] : [], now);
  const fresh = useNewCardsToday(chapter ? [chapter.id] : [], now) ?? 0;
  const recall = useRecall(chapter ? [chapter.id] : [], now);
  const progress = useChapterProgress();
  const { mutate: markOpened } = useMarkChapterOpened();
  const setCompleted = useSetChapterCompleted();
  const createExam = useCreateExam();
  const scrolled = useSharedValue(0);
  const headerInset = useHeaderInset();
  const layout = useLayout();
  // From the column's edge to the window's: the veil over the canopy spans the whole window.
  const side = (layout.width - columnWidth(layout, 'reading')) / 2;

  useEffect(() => {
    if (chapter) markOpened(chapter.id);
  }, [chapter, markOpened]);

  if (!chapter) {
    return (
      <Screen bottomInset>
        <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} tone="neutral" />
      </Screen>
    );
  }

  const done = progress.data?.get(chapter.id)?.completedAt != null;
  const siblings = course?.chapterIds ?? [];
  const next = catalog.chapter(siblings[siblings.indexOf(chapter.id) + 1] ?? '');
  const hasCards = chapter.cardIds.length > 0;
  const hasQuiz = features.exams && (chapter.questionIds.length > 0 || hasCards);
  const waiting = (counts?.due ?? 0) + fresh;
  const minutes = readingMinutes(chapter.summary);
  const art = course ? courseArt(course) : undefined;
  const tint = art ? (theme.dark ? art.onDark : art.onLight) : theme.colors.primary;

  const toggleDone = () => {
    if (!done) haptics.success();
    setCompleted.mutate({ chapterId: chapter.id, completed: !done });
  };

  const startQuiz = () => {
    createExam.mutate(
      {
        config: defaultExamConfig([chapter.id], { timeLimit: 0, feedback: 'immediate' }),
        title: t.exams.titleFor(chapter.title),
      },
      {
        onSuccess: (id) => {
          if (id) router.push({ pathname: '/exam/[attemptId]', params: { attemptId: id } });
        },
      },
    );
  };

  const footer =
    hasCards || hasQuiz ? (
      <View style={styles.footer}>
        {hasCards ? (
          <Button
            label={waiting > 0 ? t.chapter.reviewCards(waiting) : t.chapter.practiceCards}
            icon="albums"
            onPress={() =>
              router.push({
                pathname: '/review',
                params: { scope: encodeScope({ type: 'chapter', id: chapter.id }), mode: 'due' },
              })
            }
            style={styles.flex}
          />
        ) : null}
        {hasQuiz ? (
          <Button label={t.chapter.quiz} icon="checkbox" variant="tonal" loading={createExam.isPending} onPress={startQuiz} />
        ) : null}
      </View>
    ) : undefined;

  return (
    <View style={styles.flex}>
      <Screen bottomInset footer={footer} footerSolid scrollProgress={scrolled}>
        <Stack.Screen options={{ title: course?.title ?? t.common.chapter }} />
        <View style={styles.header}>
          {/* The canopy above the paper is dimmed a little, so the chapter's name reads clearly on it. */}
          <View
            pointerEvents="none"
            style={[styles.veil, { left: -side, right: -side, bottom: -layout.gap, backgroundColor: alpha(theme.colors.sceneShade, VEIL) }]}
          />
          {/* Beside the paper, where the window is wider than it, the veil fades out instead of ending on a line. */}
          <View
            pointerEvents="none"
            style={[
              styles.veilEnd,
              {
                left: -side,
                right: -side,
                bottom: -layout.gap - VEIL_END,
                backgroundImage: `linear-gradient(to bottom, ${alpha(theme.colors.sceneShade, VEIL)}, ${alpha(theme.colors.sceneShade, 0)})`,
              },
            ]}
          />
          <View style={styles.badges}>
            <Pill label={chapterLabel(chapter)} tone="primary" />
            {part ? (
              <AppText variant="caption" weight="medium" color="textMuted" adaptive bidi numberOfLines={1} style={styles.flex}>
                {part.title}
              </AppText>
            ) : null}
          </View>
          <AppText variant="headline" weight="extrabold" adaptive bidi scale={textScale * 1.12} accessibilityRole="header">
            {chapter.title}
          </AppText>
          <View style={styles.meta}>
            {minutes > 0 ? <Meta icon="time-outline" label={t.chapter.readingTime(minutes)} /> : null}
            {hasCards ? <Meta icon="albums-outline" label={t.common.cards(chapter.cardIds.length)} /> : null}
            {recall?.seenAverage != null ? (
              <Meta icon="pulse-outline" label={t.recall.chapterMeta(faPercent(recall.seenAverage))} />
            ) : null}
            {done ? <Pill label={t.chapter.markedRead} tone="success" icon="checkmark-circle" size="sm" /> : null}
          </View>
        </View>

        {/* The chapter itself is read on paper, over the forest. */}
        <Sheet>
          {chapter.summary.length > 0 ? (
            <RichContent blocks={chapter.summary} scale={textScale} />
          ) : (
            <EmptyState glyph="sprout" title={t.chapter.noSummary} />
          )}

          <View style={styles.end}>
          <Ornament />
          <Button
            label={done ? t.chapter.markedRead : t.chapter.markRead}
            icon={done ? 'checkmark-circle' : 'checkmark-circle-outline'}
            variant={done ? 'tonal' : 'outline'}
            size="lg"
            onPress={toggleDone}
            fullWidth
          />
          {next ? (
            <Surface
              padding={14}
              onPress={() => router.replace({ pathname: '/chapter/[chapterId]', params: { chapterId: next.id } })}
              accessibilityLabel={`${t.chapter.nextChapter}: ${next.title}`}>
              <View style={styles.next}>
                <View style={styles.flex}>
                  <AppText variant="caption" weight="bold" style={{ color: tint }}>
                    {`${t.chapter.nextChapter}${t.common.sep}${chapterLabel(next)}`}
                  </AppText>
                  <AppText weight="bold" bidi numberOfLines={2}>
                    {next.title}
                  </AppText>
                </View>
                <View style={[styles.go, { backgroundColor: theme.colors.surfaceMuted }]}>
                  <Icon name="arrow-forward" size={17} color="primary" />
                </View>
              </View>
            </Surface>
          ) : (
            <AppText variant="caption" color="textFaint" align="center">
              {t.chapter.lastChapter}
            </AppText>
          )}
          </View>
        </Sheet>
      </Screen>
      <ReadingLine progress={scrolled} color={theme.colors.onSceneAccent} top={headerInset} />
    </View>
  );
}

function Meta({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={styles.metaItem}>
      <Icon name={icon} size={15} color="textFaint" adaptive />
      <AppText variant="caption" weight="medium" color="textMuted" adaptive>
        {label}
      </AppText>
    </View>
  );
}

/** How dark the veil over the canopy is, and how far below the header it takes to fade out. */
const VEIL = 0.44;
const VEIL_END = 280;

/** A thin line under the header that grows as the chapter is read. */
function ReadingLine({ progress, color, top }: { progress: SharedValue<number>; color: string; top: number }) {
  const style = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  return <Animated.View pointerEvents="none" style={[styles.line, { top, backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: 8 },
  veil: { position: 'absolute', top: -800 },
  veilEnd: { position: 'absolute', height: VEIL_END },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  end: { gap: 14, marginTop: 8 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  go: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  footer: { flexDirection: 'row', gap: 10 },
  line: { position: 'absolute', start: 0, height: 3, borderTopEndRadius: 2, borderBottomEndRadius: 2 },
});
