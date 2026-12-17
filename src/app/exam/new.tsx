import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { decodeScope, scopeChapterIds } from '@/catalog/scope';
import type { Course } from '@/catalog/types';
import { defaultExamConfig, useCreateExam } from '@/features/quiz/hooks';
import { examPool } from '@/features/quiz/materialize';
import type { ExamFeedback } from '@/settings/store';
import { useSettings } from '@/settings/store';
import { t } from '@/i18n/fa';
import { faDigits } from '@/lib/format';
import {
  AppText,
  Button,
  Divider,
  Icon,
  Screen,
  SectionHeader,
  SegmentedControl,
  Stepper,
  Surface,
  ToggleRow,
  useTheme,
  type SegmentOption,
} from '@/ui';

const FEEDBACK_OPTIONS: SegmentOption<ExamFeedback>[] = [
  { value: 'immediate', label: t.builder.feedbackImmediate },
  { value: 'end', label: t.builder.feedbackEnd },
];

/** Route param `scope` (optional) preselects the chapters of a course or chapter. */
export default function NewExamScreen() {
  const params = useLocalSearchParams<{ scope?: string }>();
  const defaults = useSettings();
  const createExam = useCreateExam();

  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(scopeChapterIds(decodeScope(params.scope))));
  const [sources, setSources] = useState({ bank: true, cards: true });
  const [count, setCount] = useState(defaults.examQuestionCount);
  const [timeLimit, setTimeLimit] = useState(defaults.examTimeLimit);
  const [feedback, setFeedback] = useState<ExamFeedback>(defaults.examFeedback);
  const [error, setError] = useState<string | null>(null);

  // Keep chapters in content order, whatever order they were ticked in.
  const chapterIds = catalog.allChapterIds().filter((id) => selected.has(id));
  const pool = examPool(catalog, { chapterIds, sources });
  const available = pool.questions.length + pool.cards.length;
  const effectiveCount = Math.min(count, available);
  const canStart = effectiveCount > 0;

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
        config: defaultExamConfig(chapterIds, { count: effectiveCount, sources, timeLimit, feedback }),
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
      footer={
        <View style={styles.footer}>
          {error ? (
            <AppText variant="label" color="danger" align="center">
              {error}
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
      <SectionHeader
        title={t.builder.chapters}
        action={
          <View style={styles.headerActions}>
            <Button label={t.builder.selectAll} variant="ghost" onPress={() => toggle(allIds, true)} />
            <Button label={t.builder.selectNone} variant="ghost" onPress={() => toggle(allIds, false)} />
          </View>
        }
      />
      {catalog.courses.map((course) => (
        <CoursePicker key={course.id} course={course} selected={selected} onToggle={toggle} />
      ))}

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

      <Surface style={styles.group}>
        <View style={styles.row}>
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
    <Surface padding={0} accent={course.color} style={styles.course}>
      <CheckRow
        label={course.title}
        state={all ? 'on' : ticked > 0 ? 'mixed' : 'off'}
        bold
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
  onPress,
}: {
  label: string;
  meta?: string;
  state: 'on' | 'off' | 'mixed';
  bold?: boolean;
  indent?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const icon = state === 'on' ? 'checkbox' : state === 'mixed' ? 'remove-circle' : 'square-outline';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: state === 'mixed' ? 'mixed' : state === 'on' }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.checkRow,
        { paddingStart: indent ? 30 : 14, opacity: pressed ? 0.6 : 1 },
        state !== 'off' && !bold ? { backgroundColor: theme.colors.primarySoft } : null,
      ]}>
      <Icon name={icon} size={22} color={state === 'off' ? 'textFaint' : 'primary'} />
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
  footer: { gap: 8 },
  headerActions: { flexDirection: 'row' },
  group: { gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  field: { gap: 10 },
  course: { overflow: 'hidden' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingEnd: 14, paddingVertical: 12 },
});
