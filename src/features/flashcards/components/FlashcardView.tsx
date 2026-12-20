import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { useCatalog } from '@/catalog/store';
import { isFromLecture } from '@/catalog/labels';
import type { Flashcard } from '@/catalog/types';
import { t } from '@/i18n/fa';
import { useSettings } from '@/settings/store';
import { mix } from '@/ui/color';
import { RichContent } from '@/ui/rich/RichContent';
import { AppText, elevation, Icon, Pill, PressableScale, smooth, useLayout, useTheme } from '@/ui';

export interface FlashcardViewProps {
  card: Flashcard;
  revealed: boolean;
  isNew: boolean;
  isLearning: boolean;
  onReveal: () => void;
  /** Opens the question in the editor; the pencil shows only when given (codes that may edit). */
  onEdit?: () => void;
  /** Opens the card's chapter at the place it comes from; offered once the answer shows. */
  onOpenLesson?: () => void;
}

/** One flashcard, on top of the deck: the question, and — once revealed — the answer underneath it. */
export function FlashcardView({ card, revealed, isNew, isLearning, onReveal, onEdit, onOpenLesson }: FlashcardViewProps) {
  const catalog = useCatalog();
  const theme = useTheme();
  const { roomy, height } = useLayout();
  // On a tablet the card stands taller the taller the window is; the answer still grows it downwards.
  const tall = roomy ? { minHeight: Math.round(Math.min(480, Math.max(340, height * 0.38))) } : null;
  const scale = useSettings((s) => s.textScale);
  const chapter = catalog.chapter(card.chapterId);
  const { surface, background, border, accentBright } = theme.colors;
  const sheet = { borderColor: border, borderRadius: theme.radius.xxl };

  return (
    <Animated.View entering={FadeInDown.duration(240)} style={styles.deck}>
      {/* The edges of the cards still waiting under this one. */}
      <View style={[styles.under, styles.underFar, smooth, sheet, { backgroundColor: mix(surface, background, 0.7) }]} />
      <View style={[styles.under, styles.underNear, smooth, sheet, { backgroundColor: mix(surface, background, 0.4) }]} />

      <Pressable
        onPress={revealed ? undefined : onReveal}
        accessibilityRole={revealed ? undefined : 'button'}
        accessibilityHint={revealed ? undefined : t.review.showAnswer}
        style={[styles.card, roomy && styles.cardRoomy, tall, smooth, sheet, { backgroundColor: surface }, elevation(theme, 'lg')]}>
        <View style={styles.meta}>
          <AppText variant="caption" color="textMuted" numberOfLines={1} style={styles.flex}>
            {chapter?.title}
          </AppText>
          {isFromLecture(card) ? <Pill label={t.common.lecture} tone="lecture" icon="school" size="sm" /> : null}
          {isNew ? <Pill label={t.review.newBadge} tone="info" size="sm" /> : null}
          {isLearning ? <Pill label={t.review.learningBadge} tone="warning" size="sm" /> : null}
        </View>

        <View style={styles.side}>
          <View style={styles.sideHead}>
            <SideLabel text={t.review.question} color={theme.colors.primary} />
            {onEdit ? (
              <PressableScale
                onPress={onEdit}
                pressedScale={0.9}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t.editQuestion.edit}
                style={[styles.edit, { backgroundColor: theme.colors.surfaceMuted, borderColor: border }]}>
                <Icon name="create-outline" size={16} color="textMuted" />
              </PressableScale>
            ) : null}
          </View>
          <RichContent blocks={card.front} scale={scale * 1.08} compact />
        </View>

        {revealed ? (
          <Animated.View entering={FadeInDown.duration(240)} style={styles.side}>
            <View style={[styles.rule, { backgroundColor: border }]} />
            <SideLabel text={t.review.answer} color={accentBright} />
            <RichContent blocks={card.back} scale={scale} compact />
            {onOpenLesson ? (
              <PressableScale
                onPress={onOpenLesson}
                pressedScale={0.97}
                hitSlop={6}
                accessibilityRole="link"
                accessibilityLabel={t.review.openLesson}
                style={[styles.lesson, { backgroundColor: theme.colors.surfaceMuted, borderColor: border }]}>
                <Icon name="book-outline" size={15} color="primary" />
                <AppText variant="caption" weight="semibold" color="primary">
                  {t.review.openLesson}
                </AppText>
                <Icon name="chevron-forward" size={14} color="primary" />
              </PressableScale>
            ) : null}
          </Animated.View>
        ) : (
          <Animated.View entering={FadeIn.delay(200)} style={styles.hint}>
            <Icon name="finger-print" size={16} color="textFaint" />
            <AppText variant="caption" color="textFaint">
              {t.review.tapToReveal}
            </AppText>
          </Animated.View>
        )}
      </Pressable>
    </Animated.View>
  );
}

/** "Question" / "Answer", opened by the leaf mark. */
export function SideLabel({ text, color }: { text: string; color: string }) {
  return (
    <View style={styles.label}>
      <View style={[styles.leaf, { backgroundColor: color }]} />
      <AppText variant="caption" weight="bold" color="textMuted">
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  deck: { paddingBottom: 16 },
  under: { position: 'absolute', height: 60, borderWidth: 1 },
  underNear: { bottom: 8, left: 12, right: 12 },
  underFar: { bottom: 0, left: 26, right: 26 },
  card: { borderWidth: 1, padding: 22, gap: 18, minHeight: 300 },
  // On a tablet the card has more air around the text.
  cardRoomy: { padding: 30, gap: 22 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  side: { gap: 12 },
  sideHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  // Taller than the label: it reaches into the gaps around the row instead of pushing the text down.
  edit: { width: 30, height: 30, marginVertical: -5, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  label: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  leaf: {
    width: 10,
    height: 10,
    borderTopStartRadius: 8,
    borderBottomEndRadius: 8,
    borderTopEndRadius: 2,
    borderBottomStartRadius: 2,
  },
  rule: { height: StyleSheet.hairlineWidth, marginBottom: 6 },
  lesson: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hint: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 6, paddingTop: 12 },
});
