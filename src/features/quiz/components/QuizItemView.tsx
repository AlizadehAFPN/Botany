/**
 * Renders one exam question of any kind.
 *
 * mode:
 *  - answering: the user can change the answer
 *  - feedback:  answer locked, right/wrong shown (immediate-feedback exams)
 *  - review:    same as feedback, used on the results screen
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import type { RichText } from '@/catalog/types';
import { t } from '@/i18n/fa';
import { useSettings } from '@/settings/store';
import { RichContent } from '@/ui/rich/RichContent';
import { AppText, Button, Icon, Pill, Surface, useLayout, useOnScene, useTheme, type ColorName, type IconName, type PillTone } from '@/ui';

import { grade, keyOf, pointsOf, tickResponse } from '../grading';
import type { ChoiceItem, OpenItem, Outcome, QuizItem, QuizResponse, SelfGrade, TrueFalseItem } from '../types';

export type QuizItemMode = 'answering' | 'feedback' | 'review';

export interface QuizItemViewProps {
  item: QuizItem;
  response: QuizResponse | null;
  onChange?: (response: QuizResponse) => void;
  mode: QuizItemMode;
  /** On a wide, low window (a tablet on its side): the question on one side and its answers beside it, both in view. */
  sideBySide?: boolean;
}

export function QuizItemView({ item, response, onChange, mode, sideBySide = false }: QuizItemViewProps) {
  const scale = useSettings((s) => s.textScale);
  const layout = useLayout();
  const showResult = mode !== 'answering';
  // Straight on the photograph (while the exam runs) the question gets paper of its own, and the choices lie
  // under it as cards. Inside a card (the list of results) it is already on paper.
  const onScene = useOnScene();
  const prompt = (
    <>
      {item.origin === 'card' ? <Pill label={t.exam.generated} icon="albums-outline" tone="neutral" /> : null}
      <RichContent blocks={item.prompt} scale={scale * 1.05} compact />
      {/* The hint is about the question, so on the photograph it is written on the question's paper. */}
      {onScene && isMulti(item) ? <Hint>{t.exam.multiHint}</Hint> : null}
    </>
  );
  const answers = (
    <>
      {item.kind === 'choice' ? <ChoiceBody item={item} response={response} onChange={onChange} mode={mode} /> : null}
      {item.kind === 'truefalse' ? <TrueFalseBody item={item} response={response} onChange={onChange} mode={mode} /> : null}
      {item.kind === 'open' && keyOf(item) ? <KeyedBody item={item} response={response} onChange={onChange} mode={mode} /> : null}
      {item.kind === 'open' && !keyOf(item) ? <OpenBody item={item} response={response} onChange={onChange} mode={mode} /> : null}
      {showResult && item.kind !== 'open' ? <Feedback outcome={grade(item, response)} explanation={item.explanation} /> : null}
      {showResult && item.kind === 'open' && item.explanation.length > 0 ? (
        <Feedback outcome={null} explanation={item.explanation} />
      ) : null}
    </>
  );
  if (onScene && sideBySide) {
    return (
      <View style={[styles.sides, { gap: layout.gutter }]}>
        <Surface style={[styles.prompt, styles.flex]}>{prompt}</Surface>
        <View style={[styles.item, styles.flex]}>{answers}</View>
      </View>
    );
  }
  return (
    <View style={styles.item}>
      {onScene ? <Surface style={styles.prompt}>{prompt}</Surface> : prompt}
      {answers}
    </View>
  );
}

/* ------------------------------------------------------------------ */

const isMulti = (item: QuizItem) => item.kind === 'choice' && item.correct.length > 1;

/** A short line of guidance, written on paper. */
function Hint({ children }: { children: string }) {
  return (
    <AppText variant="caption" color="textMuted">
      {children}
    </AppText>
  );
}

/** The same line where there may be no paper under it: on the photograph it gets a chip of its own, or it would be lost among the leaves. */
function Note({ children }: { children: string }) {
  return useOnScene() ? <Pill label={children} tone="neutral" /> : <Hint>{children}</Hint>;
}

const LETTERS = ['الف', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح'];

type OptionState = 'idle' | 'selected' | 'correct' | 'wrong' | 'missed';

const OPTION_STYLE: Record<OptionState, { border: ColorName; bg: ColorName; fg: ColorName }> = {
  idle: { border: 'border', bg: 'surface', fg: 'textMuted' },
  selected: { border: 'primary', bg: 'primarySoft', fg: 'primary' },
  correct: { border: 'success', bg: 'successSoft', fg: 'success' },
  wrong: { border: 'danger', bg: 'dangerSoft', fg: 'danger' },
  missed: { border: 'success', bg: 'surface', fg: 'success' },
};

function OptionRow({
  label,
  content,
  state,
  multi,
  onPress,
}: {
  label: string;
  content: RichText;
  state: OptionState;
  multi: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const scale = useSettings((s) => s.textScale);
  const s = OPTION_STYLE[state];
  const icon: IconName | null =
    state === 'correct' || state === 'missed' ? 'checkmark' : state === 'wrong' ? 'close' : state === 'selected' ? 'checkmark' : null;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: state === 'selected' || state === 'correct' || state === 'wrong' }}
      style={({ pressed }) => [
        styles.option,
        {
          borderColor: theme.colors[s.border],
          backgroundColor: theme.colors[s.bg],
          borderRadius: theme.radius.lg,
          opacity: pressed ? 0.75 : 1,
        },
      ]}>
      <View
        style={[
          styles.marker,
          { borderRadius: multi ? 9 : 15, borderColor: state === 'idle' ? theme.colors.borderStrong : theme.colors[s.border] },
          state !== 'idle' && state !== 'missed' && { backgroundColor: theme.colors[s.border] },
        ]}>
        {icon && state !== 'missed' ? (
          <Icon name={icon} size={16} tint={theme.colors.surface} />
        ) : (
          <AppText variant="caption" weight="bold" color={s.fg}>
            {label}
          </AppText>
        )}
      </View>
      <View style={styles.flex}>
        <RichContent blocks={content} scale={scale * 0.95} compact />
      </View>
    </Pressable>
  );
}

function ChoiceBody({ item, response, onChange, mode }: QuizItemViewProps & { item: ChoiceItem }) {
  const multi = isMulti(item);
  const onScene = useOnScene();
  const selected = response?.kind === 'choice' ? response.selected : [];
  const toggle = (index: number) => {
    if (!onChange) return;
    const next = multi
      ? selected.includes(index)
        ? selected.filter((i) => i !== index)
        : [...selected, index].sort((a, b) => a - b)
      : [index];
    onChange({ kind: 'choice', selected: next });
  };
  const stateOf = (index: number): OptionState => {
    const isSelected = selected.includes(index);
    if (mode === 'answering') return isSelected ? 'selected' : 'idle';
    const isCorrect = item.correct.includes(index);
    if (isCorrect) return isSelected ? 'correct' : 'missed';
    return isSelected ? 'wrong' : 'idle';
  };
  return (
    <View style={styles.options}>
      {multi && !onScene ? <Hint>{t.exam.multiHint}</Hint> : null}
      {item.options.map((option, index) => (
        <OptionRow
          key={index}
          label={LETTERS[index] ?? String(index + 1)}
          content={option}
          state={stateOf(index)}
          multi={multi}
          onPress={mode === 'answering' ? () => toggle(index) : undefined}
        />
      ))}
    </View>
  );
}

function TrueFalseBody({ item, response, onChange, mode }: QuizItemViewProps & { item: TrueFalseItem }) {
  const theme = useTheme();
  const value = response?.kind === 'truefalse' ? response.value : null;
  const button = (option: boolean) => {
    const isSelected = value === option;
    let state: OptionState = isSelected ? 'selected' : 'idle';
    if (mode !== 'answering') {
      state = option === item.answer ? (isSelected ? 'correct' : 'missed') : isSelected ? 'wrong' : 'idle';
    }
    const s = OPTION_STYLE[state];
    return (
      <Pressable
        key={String(option)}
        disabled={mode !== 'answering'}
        onPress={() => onChange?.({ kind: 'truefalse', value: option })}
        accessibilityRole="radio"
        accessibilityState={{ checked: isSelected }}
        style={({ pressed }) => [
          styles.tfButton,
          {
            borderColor: theme.colors[s.border],
            backgroundColor: theme.colors[s.bg],
            borderRadius: theme.radius.lg,
            opacity: pressed ? 0.75 : 1,
          },
        ]}>
        <Icon name={option ? 'checkmark-circle' : 'close-circle'} size={22} color={state === 'idle' ? 'textMuted' : s.fg} />
        <AppText weight="bold" color={state === 'idle' ? 'text' : s.fg}>
          {option ? t.exam.trueLabel : t.exam.falseLabel}
        </AppText>
      </Pressable>
    );
  };
  return <View style={styles.tfRow}>{[true, false].map(button)}</View>;
}

const SELF_GRADES: { value: SelfGrade; tone: ColorName; soft: ColorName; icon: IconName }[] = [
  { value: 'wrong', tone: 'danger', soft: 'dangerSoft', icon: 'close' },
  { value: 'partial', tone: 'warning', soft: 'warningSoft', icon: 'remove' },
  { value: 'correct', tone: 'success', soft: 'successSoft', icon: 'checkmark' },
];

function OpenBody({ item, response, onChange, mode }: QuizItemViewProps & { item: OpenItem }) {
  const theme = useTheme();
  const scale = useSettings((s) => s.textScale);
  const graded = response?.kind === 'open' ? response.selfGrade : null;
  const [revealed, setRevealed] = useState(graded !== null || mode !== 'answering');

  if (!revealed) {
    return <Button label={t.exam.showModelAnswer} icon="eye" variant="tonal" onPress={() => setRevealed(true)} />;
  }
  return (
    <Animated.View entering={FadeIn.duration(200)} style={styles.open}>
      <View style={[styles.modelAnswer, { backgroundColor: theme.colors.accentSoft, borderStartColor: theme.colors.accentBright, borderRadius: theme.radius.md }]}>
        <AppText variant="caption" weight="bold" color="textMuted">
          {t.exam.modelAnswer}
        </AppText>
        <RichContent blocks={item.answer} scale={scale * 0.95} compact />
      </View>
      <Note>{t.exam.selfGradePrompt}</Note>
      <View style={styles.tfRow}>
        {SELF_GRADES.map((g) => {
          const active = graded === g.value;
          return (
            <Pressable
              key={g.value}
              disabled={mode !== 'answering'}
              onPress={() => onChange?.({ kind: 'open', selfGrade: g.value })}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              style={({ pressed }) => [
                styles.gradeButton,
                {
                  borderRadius: theme.radius.lg,
                  borderColor: active ? theme.colors[g.tone] : theme.colors.border,
                  backgroundColor: active ? theme.colors[g.soft] : theme.colors.surface,
                  opacity: pressed ? 0.75 : mode !== 'answering' && !active ? 0.5 : 1,
                },
              ]}>
              <Icon name={g.icon} size={18} color={active ? g.tone : 'textMuted'} />
              <AppText variant="label" weight="bold" color={active ? g.tone : 'text'}>
                {t.exam.selfGrade[g.value]}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}

/**
 * A written question with a mark key. The answer is written on paper first; opening the key
 * counts as having answered (with nothing ticked yet), then each key point the answer made is
 * ticked, and the grade follows from them. The full answer stays a tap away under the key.
 */
function KeyedBody({ item, response, onChange, mode }: QuizItemViewProps & { item: OpenItem }) {
  const theme = useTheme();
  const scale = useSettings((s) => s.textScale);
  const key = keyOf(item) ?? [];
  const marked = response?.kind === 'open' ? response : null;
  const ticks = new Set(marked?.ticks ?? []);
  const answering = mode === 'answering';
  const [revealed, setRevealed] = useState(marked !== null || !answering);
  const [full, setFull] = useState(false);
  const points = pointsOf(item, response);

  if (!revealed) {
    return (
      <View style={styles.open}>
        <Note>{t.exam.keyHint}</Note>
        <Button
          label={t.exam.showKey}
          icon="key-outline"
          variant="tonal"
          onPress={() => {
            setRevealed(true);
            onChange?.(tickResponse([], key.length));
          }}
        />
      </View>
    );
  }
  const toggle = (index: number) => {
    const next = ticks.has(index) ? [...ticks].filter((i) => i !== index) : [...ticks, index];
    onChange?.(tickResponse(next, key.length));
  };
  // While marking, the count only counts; once marked, it is coloured like the outcome.
  const tally = answering || !points ? 'primary' : points.got === points.of ? 'success' : points.got > 0 ? 'warning' : 'danger';
  return (
    <Animated.View entering={FadeIn.duration(200)} style={styles.open}>
      <View style={[styles.keyHeader, { backgroundColor: theme.colors.accentSoft, borderRadius: theme.radius.md }]}>
        <Icon name="key-outline" size={18} color="accent" />
        <View style={styles.flex}>
          <AppText variant="label" weight="bold">
            {t.exam.markKey}
          </AppText>
          {answering ? (
            <AppText variant="caption" color="textMuted">
              {t.exam.tickPrompt}
            </AppText>
          ) : null}
        </View>
        {points ? (
          <AppText variant="label" weight="bold" color={tally}>
            {t.exam.pointsOf(points.got, points.of)}
          </AppText>
        ) : null}
      </View>
      <View style={styles.options}>
        {key.map((point, index) => (
          <KeyPointRow
            key={index}
            content={point}
            state={ticks.has(index) ? (answering ? 'selected' : 'correct') : answering ? 'idle' : 'missedPoint'}
            onPress={answering ? () => toggle(index) : undefined}
          />
        ))}
      </View>
      <Button
        label={full ? t.exam.hideFullAnswer : t.exam.fullAnswer}
        icon={full ? 'chevron-up' : 'document-text-outline'}
        variant="ghost"
        size="sm"
        onPress={() => setFull((f) => !f)}
      />
      {full ? (
        <Animated.View
          entering={FadeIn.duration(200)}
          style={[
            styles.modelAnswer,
            { backgroundColor: theme.colors.surfaceMuted, borderStartColor: theme.colors.borderStrong, borderRadius: theme.radius.md },
          ]}>
          <RichContent blocks={item.answer} scale={scale * 0.95} compact />
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

type PointState = 'idle' | 'selected' | 'correct' | 'missedPoint';

const POINT_STYLE: Record<PointState, { border: ColorName; bg: ColorName; mark: ColorName }> = {
  idle: { border: 'border', bg: 'surface', mark: 'borderStrong' },
  selected: { border: 'primary', bg: 'primarySoft', mark: 'primary' },
  correct: { border: 'success', bg: 'successSoft', mark: 'success' },
  missedPoint: { border: 'border', bg: 'surface', mark: 'danger' },
};

/** One point of a mark key, as a box to tick; once marked, a ticked point is green and a missed one carries a red cross. */
function KeyPointRow({ content, state, onPress }: { content: RichText; state: PointState; onPress?: () => void }) {
  const theme = useTheme();
  const scale = useSettings((s) => s.textScale);
  const s = POINT_STYLE[state];
  const filled = state === 'selected' || state === 'correct';
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: filled, disabled: !onPress }}
      accessibilityHint={state === 'missedPoint' ? t.exam.missedPoint : undefined}
      style={({ pressed }) => [
        styles.option,
        {
          borderColor: theme.colors[s.border],
          backgroundColor: theme.colors[s.bg],
          borderRadius: theme.radius.lg,
          opacity: pressed ? 0.75 : 1,
        },
      ]}>
      <View style={[styles.marker, { borderRadius: 8, borderColor: theme.colors[s.mark] }, filled && { backgroundColor: theme.colors[s.mark] }]}>
        {filled ? <Icon name="checkmark" size={18} tint={theme.colors.surface} /> : null}
        {state === 'missedPoint' ? <Icon name="close" size={18} color="danger" /> : null}
      </View>
      <View style={[styles.flex, state === 'missedPoint' && styles.missed]}>
        <RichContent blocks={content} scale={scale * 0.95} compact />
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */

const OUTCOME_UI: Record<Outcome, { tone: PillTone; icon: IconName }> = {
  correct: { tone: 'success', icon: 'checkmark-circle' },
  partial: { tone: 'warning', icon: 'remove-circle' },
  wrong: { tone: 'danger', icon: 'close-circle' },
  skipped: { tone: 'neutral', icon: 'ellipse-outline' },
};

export function OutcomePill({ outcome }: { outcome: Outcome }) {
  const ui = OUTCOME_UI[outcome];
  return <Pill label={t.exam.outcome[outcome]} tone={ui.tone} icon={ui.icon} />;
}

function Feedback({ outcome, explanation }: { outcome: Outcome | null; explanation: RichText }) {
  const theme = useTheme();
  const scale = useSettings((s) => s.textScale);
  if (!outcome && explanation.length === 0) return null;
  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      style={[styles.feedback, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.lg }]}>
      {outcome ? <OutcomePill outcome={outcome} /> : null}
      {explanation.length > 0 ? (
        <View style={styles.explanation}>
          <AppText variant="caption" weight="bold" color="textMuted">
            {t.exam.explanation}
          </AppText>
          <RichContent blocks={explanation} scale={scale * 0.95} compact />
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  item: { gap: 16 },
  prompt: { gap: 12 },
  sides: { flexDirection: 'row', alignItems: 'flex-start' },
  options: { gap: 10 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1.5, borderCurve: 'continuous' },
  marker: { width: 30, height: 30, borderWidth: 1.5, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  tfRow: { flexDirection: 'row', gap: 10 },
  tfButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderWidth: 1.5,
    borderCurve: 'continuous',
  },
  open: { gap: 12 },
  keyHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderCurve: 'continuous' },
  missed: { opacity: 0.6 },
  modelAnswer: { padding: 14, gap: 6, borderStartWidth: 4, borderCurve: 'continuous' },
  gradeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderWidth: 1.5,
    borderCurve: 'continuous',
  },
  feedback: { padding: 14, gap: 10, borderCurve: 'continuous' },
  explanation: { gap: 4 },
});
