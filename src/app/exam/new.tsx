import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { decodeScope, scopeChapterIds } from '@/catalog/scope';
import type { Course } from '@/catalog/types';
import { useNow } from '@/db/queries';
import { useRecall } from '@/features/flashcards/hooks';
import { CourseEmblem } from '@/features/library/components/CourseCover';
import { defaultExamConfig, useCreateExam } from '@/features/quiz/hooks';
import { examPool } from '@/features/quiz/materialize';
import type { ExamFocus } from '@/features/quiz/types';
import type { ExamFeedback } from '@/settings/store';
import { useSettings } from '@/settings/store';
import { t } from '@/i18n/fa';
import { faDigits, faPercent } from '@/lib/format';
import {
  AppText,
  Button,
  Columns,
  columnWidth,
  Divider,
  Icon,
  IconTile,
  Pill,
  Screen,
  SectionHeader,
  SegmentedControl,
  Stepper,
  Surface,
  ToggleRow,
  useLayout,
  useTheme,
  type SegmentOption,
} from '@/ui';

const FEEDBACK_OPTIONS: SegmentOption<ExamFeedback>[] = [
  { value: 'immediate', label: t.builder.feedbackImmediate },
  { value: 'end', label: t.builder.feedbackEnd },
];

const FOCUS_OPTIONS: SegmentOption<ExamFocus>[] = [
  { value: 'random', label: t.builder.focusRandom, icon: 'shuffle' },
  { value: 'weak', label: t.builder.focusWeak, icon: 'locate-outline' },
];

/** Route param `scope` (optional) preselects the chapters of a course or chapter. */
export default function NewExamScreen() {
  const params = useLocalSearchParams<{ scope?: string }>();
  const defaults = useSettings();
  const createExam = useCreateExam();
  const layout = useLayout();
  // On a wide window the chapters sit beside the settings of the exam, and the button is as wide as one of the two columns.
  const wide = layout.size === 'expanded';

  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(scopeChapterIds(decodeScope(params.scope))));
  const [sources, setSources] = useState({ bank: true, cards: true });
  const [count, setCount] = useState(defaults.examQuestionCount);
  const [timeLimit, setTimeLimit] = useState(defaults.examTimeLimit);
  const [feedback, setFeedback] = useState<ExamFeedback>(defaults.examFeedback);
  const [focus, setFocus] = useState<ExamFocus>('random');
  const [error, setError] = useState<string | null>(null);
  const now = useNow();

  // Keep chapters in content order, whatever order they were ticked in.
  const chapterIds = catalog.allChapterIds().filter((id) => selected.has(id));
  const pool = examPool(catalog, { chapterIds, sources });
  const available = pool.questions.length + pool.cards.length;
  const effectiveCount = Math.min(count, available);
  const canStart = effectiveCount > 0;
  const recall = useRecall(chapterIds, now);

  const toggle = (ids: readonly string[], on: boolean) => {
    setError(null);
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const start = () => {
    if (!canStart) {
      setError(t.builder.nothingSelected);
      return;
    }
    createExam.mutate(
      {
        config: defaultExamConfig(chapterIds, { count: effectiveCount, sources, focus, timeLimit, feedback }),
        title: examTitle(chapterIds),
      },
      {
        onSuccess: (id) => {
          if (id) router.replace({ pathname: '/exam/[attemptId]', params: { attemptId: id } });
          else setError(t.builder.noQuestions);
        },
      },
    );
  };

  const allIds = catalog.allChapterIds();

  return (
    <Screen
      bottomInset
      width={wide ? 'wide' : 'reading'}
      footer={
        <View style={[styles.footer, wide ? { width: (columnWidth(layout, 'wide') - layout.gutter) / 2 } : null]}>
          {error ? (
            // The footer floats over the photograph: the message keeps its own paper under it.
            <View style={styles.error}>
              <Pill label={error} tone="danger" />
            </View>
          ) : null}
          <Button
            label={t.builder.start}
            icon="play"
            size="lg"
            fullWidth
            disabled={!canStart}
            loading={createExam.isPending}
            onPress={start}
          />
        </View>
      }>
      <Columns
        lead={
          <>
            <SectionHeader
              title={t.builder.chapters}
              action={
                <View style={styles.headerActions}>
                  <Button label={t.builder.selectAll} variant="tonal" size="sm" onPress={() => toggle(allIds, true)} />
                  <Button label={t.builder.selectNone} variant="tonal" size="sm" onPress={() => toggle(allIds, false)} />
                </View>
              }
            />
            {catalog.courses.map((course) => (
              <CoursePicker key={course.id} course={course} selected={selected} onToggle={toggle} />
            ))}
          </>
        }>
        <SectionHeader title={t.builder.sources} />
        <Surface style={styles.group}>
          <ToggleRow
            label={t.builder.bank}
            description={t.builder.bankHint}
            value={sources.bank}
            onChange={(bank) => setSources((s) => ({ ...s, bank }))}
          />
          <Divider />
          <ToggleRow
            label={t.builder.fromCards}
            description={t.builder.fromCardsHint}
            value={sources.cards}
            onChange={(cards) => setSources((s) => ({ ...s, cards }))}
          />
        </Surface>

        <Surface style={styles.field}>
          <AppText weight="medium">{t.builder.focus}</AppText>
          <SegmentedControl options={FOCUS_OPTIONS} value={focus} onChange={setFocus} />
          <AppText variant="caption" color="textMuted">
            {focus === 'weak' ? t.builder.focusWeakHint : t.builder.focusRandomHint}
          </AppText>
          {recall && recall.seen > 0 ? (
            <AppText variant="caption" weight="semibold" color="primary">
              {t.builder.readiness(faPercent(recall.overall))}
            </AppText>
          ) : null}
        </Surface>

        <Surface style={styles.group}>
          <View style={styles.row}>
            <IconTile icon="list" tone="info" size={36} />
            <View style={styles.flex}>
              <AppText weight="medium">{t.builder.count}</AppText>
              <AppText variant="caption" color="textMuted">
                {t.builder.available(available)}
              </AppText>
            </View>
            <Stepper value={effectiveCount} min={available > 0 ? 1 : 0} max={Math.max(available, 1)} onChange={setCount} />
          </View>
          <Divider />
          <View style={styles.row}>
            <IconTile icon="timer-outline" tone="warning" size={36} />
            <View style={styles.flex}>
              <AppText weight="medium">{t.builder.timeLimit}</AppText>
              <AppText variant="caption" color="textMuted">
                {timeLimit === 0 ? t.builder.noLimit : t.common.minutes(timeLimit)}
              </AppText>
            </View>
            <Stepper
              value={timeLimit}
              min={0}
              max={180}
              step={5}
              format={(v) => (v === 0 ? '∞' : faDigits(v))}
              onChange={setTimeLimit}
            />
          </View>
          <Divider />
          <View style={styles.field}>
            <AppText weight="medium">{t.builder.feedback}</AppText>
            <SegmentedControl options={FEEDBACK_OPTIONS} value={feedback} onChange={setFeedback} />
          </View>
        </Surface>
      </Columns>
    </Screen>
  );
}

function CoursePicker({
  course,
  selected,
  onToggle,
}: {
  course: Course;
  selected: ReadonlySet<string>;
  onToggle: (ids: readonly string[], on: boolean) => void;
}) {
  const chapters = catalog.chaptersOf(course.id);
  const ticked = chapters.filter((c) => selected.has(c.id)).length;
  const all = ticked === chapters.length && chapters.length > 0;
  return (
    <Surface padding={0} style={styles.course}>
      <CheckRow
        label={course.title}
        state={all ? 'on' : ticked > 0 ? 'mixed' : 'off'}
        bold
        leading={<CourseEmblem course={course} size={36} />}
        onPress={() => onToggle(course.chapterIds, !all)}
      />
      {chapters.map((chapter) => (
        <View key={chapter.id}>
          <Divider />
          <CheckRow
            label={chapter.title}
            meta={t.common.questions(chapter.questionIds.length + chapter.cardIds.length)}
            state={selected.has(chapter.id) ? 'on' : 'off'}
            indent
            onPress={() => onToggle([chapter.id], !selected.has(chapter.id))}
          />
        </View>
      ))}
    </Surface>
  );
}

function CheckRow({
  label,
  meta,
  state,
  bold,
  indent,
  leading,
  onPress,
}: {
  label: string;
  meta?: string;
  state: 'on' | 'off' | 'mixed';
  bold?: boolean;
  indent?: boolean;
  leading?: React.ReactNode;
  onPress: () => void;
}) {
  const theme = useTheme();
  const ticked = state !== 'off';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: state === 'mixed' ? 'mixed' : state === 'on' }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.checkRow,
        { paddingStart: indent ? 22 : 14, opacity: pressed ? 0.6 : 1 },
      ]}>
      <View
        style={[
          styles.check,
          { borderColor: ticked ? theme.colors.primary : theme.colors.borderStrong, backgroundColor: ticked ? theme.colors.primary : 'transparent' },
        ]}>
        {ticked ? <Icon name={state === 'mixed' ? 'remove' : 'checkmark'} size={16} color="onPrimary" /> : null}
      </View>
      {leading}
      <AppText weight={bold ? 'bold' : 'regular'} bidi style={styles.flex}>
        {label}
      </AppText>
      {meta ? (
        <AppText variant="caption" color="textMuted">
          {meta}
        </AppText>
      ) : null}
    </Pressable>
  );
}

/** "آزمون: <course or chapter>" when the selection is exactly one of them, otherwise a mixed title. */
function examTitle(chapterIds: string[]): string {
  if (chapterIds.length === 1) {
    const chapter = catalog.chapter(chapterIds[0]);
    if (chapter) return t.exams.titleFor(chapter.title);
  }
  if (chapterIds.length === catalog.totals.chapters && catalog.courses.length > 1) return t.exams.titleFor(t.common.all);
  const course = catalog.courses.find(
    (c) => c.chapterIds.length === chapterIds.length && c.chapterIds.every((id) => chapterIds.includes(id)),
  );
  if (course) return t.exams.titleFor(course.title);
  return t.exams.mixedTitle(chapterIds.length);
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { gap: 8, alignSelf: 'center', width: '100%' },
  error: { alignSelf: 'center' },
  // The buttons are taller than the heading's line; pulled in, this heading is as tall as the one beside it.
  headerActions: { flexDirection: 'row', gap: 8, marginVertical: -4 },
  group: { gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  field: { gap: 10 },
  course: { overflow: 'hidden' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingEnd: 14, paddingVertical: 12 },
  check: { width: 24, height: 24, borderRadius: 8, borderCurve: 'continuous', borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
