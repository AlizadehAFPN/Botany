import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Catalog } from '@/catalog/catalog';
import { chapterLabel } from '@/catalog/labels';
import { decodeScope, scopeChapterIds } from '@/catalog/scope';
import { useCatalog } from '@/catalog/store';
import type { Course } from '@/catalog/types';
import { useNow } from '@/db/queries';
import { useRecall } from '@/features/flashcards/hooks';
import { CourseEmblem } from '@/features/library/components/CourseCover';
import { defaultExamConfig, useCreateExam } from '@/features/quiz/hooks';
import { examPool } from '@/features/quiz/materialize';
import type { ExamFocus } from '@/features/quiz/types';
import { t } from '@/i18n/fa';
import { faDigits, faPercent } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import type { ExamFeedback } from '@/settings/store';
import { useSettings } from '@/settings/store';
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

type CheckState = 'on' | 'off' | 'mixed';

function checkState(ids: readonly string[], selected: ReadonlySet<string>): CheckState {
  const ticked = ids.filter((id) => selected.has(id)).length;
  return ticked === 0 ? 'off' : ticked === ids.length ? 'on' : 'mixed';
}

/**
 * Builds an exam in two steps that fit on one page: what it is made from (one row per course,
 * opened only to pick single chapters), then how it runs. Route param `scope` (optional)
 * preselects the chapters of a course, a part or a chapter.
 */
export default function NewExamScreen() {
  const catalog = useCatalog();
  const params = useLocalSearchParams<{ scope?: string }>();
  const defaults = useSettings();
  const createExam = useCreateExam();
  const layout = useLayout();
  // On a wide window the chapters sit beside the settings of the exam, and the button is as wide as one of the two columns.
  const wide = layout.size === 'expanded';

  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(scopeChapterIds(catalog, decodeScope(catalog, params.scope))));
  // A course opens by itself only where its chapters are worth seeing: when some of them are picked and some are not.
  const [opened, setOpened] = useState<ReadonlySet<string>>(
    () => new Set(catalog.courses.filter((c) => checkState(c.chapterIds, selected) === 'mixed').map((c) => c.id)),
  );
  const [sources, setSources] = useState({ bank: true, cards: true });
  const [count, setCount] = useState(defaults.examQuestionCount);
  const [timeLimit, setTimeLimit] = useState(defaults.examTimeLimit);
  const [feedback, setFeedback] = useState<ExamFeedback>(defaults.examFeedback);
  const [focus, setFocus] = useState<ExamFocus>('random');
  const [error, setError] = useState<string | null>(null);
  const now = useNow();

  // Keep chapters in content order, whatever order they were ticked in.
  const allIds = catalog.allChapterIds();
  const chapterIds = allIds.filter((id) => selected.has(id));
  const pool = examPool(catalog, { chapterIds, sources });
  const available = pool.questions.length + pool.cards.length;
  const effectiveCount = Math.min(count, available);
  const canStart = effectiveCount > 0;
  const recall = useRecall(chapterIds, now);
  const everything = chapterIds.length === allIds.length;

  const toggle = (ids: readonly string[], on: boolean) => {
    haptics.tap();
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

  const toggleOpened = (courseId: string) =>
    setOpened((prev) => {
      const next = new Set(prev);
      if (!next.delete(courseId)) next.add(courseId);
      return next;
    });

  const start = () => {
    if (!canStart) {
      setError(t.builder.nothingSelected);
      return;
    }
    createExam.mutate(
      {
        config: defaultExamConfig(chapterIds, { count: effectiveCount, sources, focus, timeLimit, feedback }),
        title: examTitle(catalog, chapterIds),
      },
      {
        onSuccess: (id) => {
          if (id) router.replace({ pathname: '/exam/[attemptId]', params: { attemptId: id } });
          else setError(t.builder.noQuestions);
        },
      },
    );
  };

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
          ) : canStart ? (
            <AppText variant="caption" weight="medium" color="textMuted" align="center" adaptive>
              {t.builder.summary(effectiveCount, chapterIds.length, timeLimit === 0 ? t.builder.summaryNoLimit : t.common.minutes(timeLimit))}
            </AppText>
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
              title={t.builder.scope}
              subtitle={t.builder.chaptersOf(chapterIds.length, allIds.length)}
              action={
                <Button
                  label={everything ? t.builder.selectNone : t.builder.selectAll}
                  variant="tonal"
                  size="sm"
                  onPress={() => toggle(allIds, !everything)}
                />
              }
            />
            {catalog.courses.map((course) => (
              <CoursePicker
                key={course.id}
                course={course}
                selected={selected}
                open={opened.has(course.id)}
                onOpen={() => toggleOpened(course.id)}
                onToggle={toggle}
              />
            ))}
          </>
        }>
        <SectionHeader title={t.builder.settings} />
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
      </Columns>
    </Screen>
  );
}

interface CoursePickerProps {
  course: Course;
  selected: ReadonlySet<string>;
  /** Whether the course's chapters are shown under it. */
  open: boolean;
  onOpen: () => void;
  onToggle: (ids: readonly string[], on: boolean) => void;
}

/**
 * A course as one row: its box ticks every chapter at once, the rest of the row opens the
 * chapters (grouped by part, each part with a box of its own) to pick among them.
 */
function CoursePicker({ course, selected, open, onOpen, onToggle }: CoursePickerProps) {
  const catalog = useCatalog();
  const parts = catalog.partsOf(course.id);
  const state = checkState(course.chapterIds, selected);
  const ticked = course.chapterIds.filter((id) => selected.has(id)).length;
  return (
    <Surface padding={0} style={styles.course}>
      <View style={styles.courseRow}>
        <Check state={state} label={course.title} onPress={() => onToggle(course.chapterIds, state !== 'on')} />
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={`${open ? t.builder.hideChapters : t.builder.showChapters}: ${course.title}`}
          accessibilityState={{ expanded: open }}
          style={({ pressed }) => [styles.courseMain, { opacity: pressed ? 0.6 : 1 }]}>
          <CourseEmblem course={course} size={40} />
          <View style={styles.flex}>
            <AppText weight="bold" bidi numberOfLines={2}>
              {course.title}
            </AppText>
            <AppText variant="caption" color={state === 'off' ? 'textMuted' : 'primary'} weight={state === 'off' ? 'regular' : 'semibold'}>
              {t.builder.chaptersOf(ticked, course.chapterIds.length)}
            </AppText>
          </View>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color="textFaint" />
        </Pressable>
      </View>
      {open
        ? parts.map((part, i) => {
            const ids = part.chapters.map((c) => c.id);
            const partState = checkState(ids, selected);
            return (
              <View key={part.title ?? i}>
                {part.title && parts.length > 1 ? (
                  <>
                    <Divider />
                    <CheckRow label={part.title} state={partState} bold indent={1} onPress={() => onToggle(ids, partState !== 'on')} />
                  </>
                ) : null}
                {part.chapters.map((chapter) => (
                  <View key={chapter.id}>
                    <Divider />
                    <CheckRow
                      label={chapter.title}
                      caption={chapterLabel(chapter)}
                      meta={t.common.questions(chapter.questionIds.length + chapter.cardIds.length)}
                      state={selected.has(chapter.id) ? 'on' : 'off'}
                      indent={part.title && parts.length > 1 ? 2 : 1}
                      onPress={() => onToggle([chapter.id], !selected.has(chapter.id))}
                    />
                  </View>
                ))}
              </View>
            );
          })
        : null}
    </Surface>
  );
}

/** The box itself: ticked, empty, or a dash when only some of what it stands for is picked. */
function Box({ state }: { state: CheckState }) {
  const theme = useTheme();
  const ticked = state !== 'off';
  return (
    <View
      style={[
        styles.check,
        { borderColor: ticked ? theme.colors.primary : theme.colors.borderStrong, backgroundColor: ticked ? theme.colors.primary : 'transparent' },
      ]}>
      {ticked ? <Icon name={state === 'mixed' ? 'remove' : 'checkmark'} size={16} color="onPrimary" /> : null}
    </View>
  );
}

/** A box that is a button of its own, with room around it for a finger. */
function Check({ state, label, onPress }: { state: CheckState; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: state === 'mixed' ? 'mixed' : state === 'on' }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.checkTarget, { opacity: pressed ? 0.6 : 1 }]}>
      <Box state={state} />
    </Pressable>
  );
}

interface CheckRowProps {
  label: string;
  /** A small line above the label (the chapter's number). */
  caption?: string;
  meta?: string;
  state: CheckState;
  bold?: boolean;
  /** How deep the row sits under its course: 1 for a part or a chapter, 2 for a chapter of a part. */
  indent: 1 | 2;
  onPress: () => void;
}

function CheckRow({ label, caption, meta, state, bold, indent, onPress }: CheckRowProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: state === 'mixed' ? 'mixed' : state === 'on' }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.checkRow, { paddingStart: 14 + (indent - 1) * 18, opacity: pressed ? 0.6 : 1 }]}>
      <Box state={state} />
      <View style={styles.flex}>
        {caption ? (
          <AppText variant="caption" color="textFaint">
            {caption}
          </AppText>
        ) : null}
        <AppText weight={bold ? 'bold' : 'regular'} bidi>
          {label}
        </AppText>
      </View>
      {meta ? (
        <AppText variant="caption" color="textMuted">
          {meta}
        </AppText>
      ) : null}
    </Pressable>
  );
}

/** "آزمون: <course, part or chapter>" when the selection is exactly one of them, otherwise a mixed title. */
function examTitle(catalog: Catalog, chapterIds: string[]): string {
  if (chapterIds.length === 1) {
    const chapter = catalog.chapter(chapterIds[0]);
    if (chapter) return t.exams.titleFor(chapter.title);
  }
  if (chapterIds.length === catalog.totals.chapters && catalog.courses.length > 1) return t.exams.titleFor(t.common.all);
  const same = (ids: readonly string[]) => ids.length === chapterIds.length && ids.every((id) => chapterIds.includes(id));
  const course = catalog.courses.find((c) => same(c.chapterIds));
  if (course) return t.exams.titleFor(course.title);
  const part = catalog.courses.flatMap((c) => c.parts).find((p) => same(p.chapterIds));
  if (part) return t.exams.titleFor(part.title);
  return t.exams.mixedTitle(chapterIds.length);
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { gap: 8, alignSelf: 'center', width: '100%' },
  error: { alignSelf: 'center' },
  group: { gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  field: { gap: 10 },
  course: { overflow: 'hidden' },
  courseRow: { flexDirection: 'row', alignItems: 'center' },
  courseMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingEnd: 14, paddingVertical: 12 },
  checkTarget: { paddingStart: 14, paddingEnd: 12, paddingVertical: 20 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingEnd: 14, paddingVertical: 10 },
  check: { width: 24, height: 24, borderRadius: 8, borderCurve: 'continuous', borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
