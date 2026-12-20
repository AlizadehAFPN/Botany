/**
 * Editing a flashcard's question from the app: its text as light Markdown, a preview drawn as
 * on the card, and one button that saves it into the course and publishes it.
 */
import { router, usePreventRemove } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Keyboard, StyleSheet, TextInput, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import type { Flashcard } from '@/catalog/types';
import { useKeyboardLift } from '@/features/ask/keyboard';
import { SideLabel } from '@/features/flashcards/components/FlashcardView';
import { t } from '@/i18n/fa';
import { haptics } from '@/lib/haptics';
import { useSettings } from '@/settings/store';
import { RichContent } from '@/ui/rich/RichContent';
import { AppText, Button, EmptyState, Icon, Screen, SectionHeader, Surface, useTheme } from '@/ui';

import { compileQuestion, MAX_QUESTION_TEXT, questionMarkdown, withQuestionText } from '../../../../packages/content-core/src/question';
import { EditError } from '../api';
import { useSaveQuestion } from '../hooks';

export function QuestionEditor({ card }: { card: Flashcard }) {
  const original = questionMarkdown(card.front);
  if (original === null) {
    return (
      <Screen bottomInset>
        <EmptyState icon="create-outline" tone="neutral" title={t.editQuestion.notEditable} message={t.editQuestion.notEditableMessage} />
      </Screen>
    );
  }
  return <Editor card={card} original={original} />;
}

function Editor({ card, original }: { card: Flashcard; original: string }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const scale = useSettings((s) => s.textScale);
  const lift = useKeyboardLift();
  const save = useSaveQuestion();
  const [text, setText] = useState(original);
  const [saved, setSaved] = useState(false);
  const [discarded, setDiscarded] = useState(false);

  const compiled = compileQuestion(text);
  const changed = text.trim() !== original;
  const ready = changed && compiled.ok && !save.isPending;
  const pictures = card.front.some((b) => b.type === 'image');
  const chapter = catalog.chapter(card.chapterId);

  // Leaving with unsaved text asks first; while saving, the screen stays until the server answers.
  usePreventRemove((changed || save.isPending) && !saved && !discarded, ({ repeat }) => {
    if (save.isPending) return;
    Keyboard.dismiss();
    Alert.alert(t.editQuestion.discardTitle, t.editQuestion.discardMessage, [
      { text: t.editQuestion.keepEditing, style: 'cancel' },
      {
        text: t.editQuestion.discardConfirm,
        style: 'destructive',
        onPress: () => {
          setDiscarded(true);
          repeat();
        },
      },
    ]);
  });

  // Saved: back to the card once the screen no longer holds on to its text.
  useEffect(() => {
    if (saved) router.back();
  }, [saved]);

  const submit = async () => {
    if (!ready) return;
    Keyboard.dismiss();
    try {
      await save.mutateAsync({ card, text });
      haptics.success();
      setSaved(true);
    } catch {
      haptics.error();
    }
  };

  const textError = changed && !compiled.ok ? compiled.error : null;
  const saveError = save.error instanceof EditError ? save.error : save.error ? new EditError('server') : null;
  const errorText = textError
    ? textError === 'too_long'
      ? t.editQuestion.textErrors.too_long(MAX_QUESTION_TEXT)
      : t.editQuestion.textErrors[textError]
    : saveError
      ? saveError.kind === 'bad_text' && saveError.reason
        ? saveError.reason === 'too_long'
          ? t.editQuestion.textErrors.too_long(MAX_QUESTION_TEXT)
          : t.editQuestion.textErrors[saveError.reason]
        : t.editQuestion.errors[saveError.kind]
      : null;

  return (
    <Screen
      bottomInset
      footerLift={lift}
      footer={
        <Button
          label={t.editQuestion.save}
          icon="cloud-upload-outline"
          size="lg"
          fullWidth
          disabled={!ready}
          loading={save.isPending}
          onPress={() => void submit()}
        />
      }>
      <Surface style={styles.group}>
        {chapter ? (
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {chapter.title}
          </AppText>
        ) : null}
        <SideLabel text={t.editQuestion.field} color={theme.colors.primary} />
        <TextInput
          value={text}
          onChangeText={(next) => {
            setText(next);
            if (save.error) save.reset();
          }}
          multiline
          scrollEnabled={false}
          autoFocus
          maxLength={MAX_QUESTION_TEXT}
          editable={!save.isPending}
          accessibilityLabel={t.editQuestion.field}
          style={[
            styles.input,
            {
              color: theme.colors.text,
              fontFamily: theme.fonts.regular,
              fontSize: theme.type.body.fontSize,
              borderColor: errorText ? theme.colors.danger : theme.colors.border,
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.surfaceMuted,
            },
          ]}
        />
        {errorText ? (
          <View style={styles.row}>
            <Icon name="alert-circle" size={16} color="danger" />
            <AppText variant="caption" color="danger" style={styles.flex}>
              {errorText}
            </AppText>
          </View>
        ) : null}
        <AppText variant="caption" color="textFaint">
          {t.editQuestion.hint}
        </AppText>
        {pictures ? (
          <View style={styles.row}>
            <Icon name="image-outline" size={16} color="textFaint" />
            <AppText variant="caption" color="textFaint" style={styles.flex}>
              {t.editQuestion.pictures}
            </AppText>
          </View>
        ) : null}
        <View style={[styles.note, { borderTopColor: theme.colors.border }]}>
          <Icon name="cloud-upload-outline" size={16} color="textMuted" />
          <AppText variant="caption" color="textMuted" style={styles.flex}>
            {t.editQuestion.publishNote}
          </AppText>
        </View>
      </Surface>

      {compiled.ok ? (
        <>
          <SectionHeader title={t.editQuestion.preview} />
          <Surface style={styles.preview}>
            <SideLabel text={t.review.question} color={theme.colors.primary} />
            <RichContent blocks={withQuestionText(card.front, compiled.blocks)} scale={scale * 1.08} compact />
          </Surface>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: 12 },
  input: {
    borderWidth: 1,
    borderCurve: 'continuous',
    minHeight: 132,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    textAlign: 'right',
    textAlignVertical: 'top',
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  preview: { gap: 12 },
});
