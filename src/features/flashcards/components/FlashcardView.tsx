import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { catalog } from '@/catalog/catalog';
import { isFromLecture } from '@/catalog/labels';
import type { Flashcard } from '@/catalog/types';
import { t } from '@/i18n/fa';
import { useSettings } from '@/settings/store';
import { RichContent } from '@/ui/rich/RichContent';
import { AppText, Pill, useTheme } from '@/ui';

export interface FlashcardViewProps {
  card: Flashcard;
  revealed: boolean;
  isNew: boolean;
  isLearning: boolean;
  onReveal: () => void;
}

/** One flashcard: the question, and — once revealed — the answer underneath it. */
export function FlashcardView({ card, revealed, isNew, isLearning, onReveal }: FlashcardViewProps) {
  const theme = useTheme();
  const scale = useSettings((s) => s.textScale);
  const chapter = catalog.chapter(card.chapterId);

  return (
    <Pressable
      onPress={revealed ? undefined : onReveal}
      accessibilityRole={revealed ? undefined : 'button'}
      accessibilityHint={revealed ? undefined : t.review.showAnswer}
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.xl,
        },
      ]}>
      <View style={styles.meta}>
        <AppText variant="caption" color="textMuted" numberOfLines={1} style={styles.flex}>
          {chapter?.title}
        </AppText>
        {isFromLecture(card) ? <Pill label={t.common.lecture} tone="lecture" icon="school" /> : null}
        {isNew ? <Pill label={t.review.newBadge} tone="info" /> : null}
        {isLearning ? <Pill label={t.review.learningBadge} tone="warning" /> : null}
      </View>

      <RichContent blocks={card.front} scale={scale * 1.08} compact />

      {revealed ? (
        <Animated.View entering={FadeInDown.duration(220)} style={styles.answer}>
          <View style={[styles.rule, { backgroundColor: theme.colors.border }]} />
          <RichContent blocks={card.back} scale={scale} compact />
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderWidth: 1, padding: 20, gap: 14, minHeight: 220 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  answer: { gap: 14 },
  rule: { height: StyleSheet.hairlineWidth },
});
