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
import { AppText, Button, Icon, Pill, useTheme, type ColorName, type IconName, type PillTone } from '@/ui';

import { grade } from '../grading';
import type { ChoiceItem, OpenItem, Outcome, QuizItem, QuizResponse, SelfGrade, TrueFalseItem } from '../types';

export type QuizItemMode = 'answering' | 'feedback' | 'review';

export interface QuizItemViewProps {
  item: QuizItem;
  response: QuizResponse | null;
  onChange?: (response: QuizResponse) => void;
  mode: QuizItemMode;
}

export function QuizItemView({ item, response, onChange, mode }: QuizItemViewProps) {
  const scale = useSettings((s) => s.textScale);
  const showResult = mode !== 'answering';
  return (
    <View style={styles.item}>
      {item.origin === 'card' ? <Pill label={t.exam.generated} icon="albums-outline" tone="neutral" /> : null}
      <RichContent blocks={item.prompt} scale={scale * 1.05} compact />
      {item.kind === 'choice' ? <ChoiceBody item={item} response={response} onChange={onChange} mode={mode} /> : null}
      {item.kind === 'truefalse' ? <TrueFalseBody item={item} response={response} onChange={onChange} mode={mode} /> : null}
      {item.kind === 'open' ? <OpenBody item={item} response={response} onChange={onChange} mode={mode} /> : null}
      {showResult && item.kind !== 'open' ? <Feedback outcome={grade(item, response)} explanation={item.explanation} /> : null}
      {showResult && item.kind === 'open' && item.explanation.length > 0 ? (
        <Feedback outcome={null} explanation={item.explanation} />
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */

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
          borderRadius: theme.radius.md,
          opacity: pressed ? 0.75 : 1,
        },
      ]}>
      <View
        style={[
          styles.marker,
          { borderRadius: multi ? 6 : 14, borderColor: theme.colors[s.border] },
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
  const multi = item.correct.length > 1;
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
      {multi ? (
        <AppText variant="caption" color="textMuted">
          {t.exam.multiHint}
        </AppText>
      ) : null}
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
            borderRadius: theme.radius.md,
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
      <View style={[styles.modelAnswer, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md }]}>
        <AppText variant="caption" weight="bold" color="textMuted">
          {t.exam.modelAnswer}
        </AppText>
        <RichContent blocks={item.answer} scale={scale * 0.95} compact />
      </View>
      <AppText variant="caption" color="textMuted">
        {t.exam.selfGradePrompt}
      </AppText>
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
                  borderRadius: theme.radius.md,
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
      style={[styles.feedback, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md }]}>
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
  options: { gap: 10 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1.5 },
  marker: { width: 28, height: 28, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  tfRow: { flexDirection: 'row', gap: 10 },
  tfButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderWidth: 1.5 },
  open: { gap: 12 },
  modelAnswer: { padding: 12, gap: 6 },
  gradeButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, borderWidth: 1.5 },
  feedback: { padding: 12, gap: 10 },
  explanation: { gap: 4 },
});
