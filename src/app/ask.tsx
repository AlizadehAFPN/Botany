import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Alert, Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { scrollTo, useAnimatedReaction, useAnimatedRef, useSharedValue } from 'react-native-reanimated';

import type { Catalog } from '@/catalog/catalog';
import { chapterLabel } from '@/catalog/labels';
import { useCatalog } from '@/catalog/store';
import { AnswerCard, Composer, QuestionBubble } from '@/features/ask/components/Conversation';
import { chapterOfFocus, questionLine } from '@/features/ask/context';
import { focusOf, type AskFocus, type AskParams } from '@/features/ask/focus';
import { useKeyboardLift } from '@/features/ask/keyboard';
import { useAskChat } from '@/features/ask/store';
import { useSyncStore } from '@/features/sync/store';
import { t } from '@/i18n/fa';
import { useSettings } from '@/settings/store';
import {
  AppText,
  EmptyState,
  Icon,
  IconTile,
  Pill,
  PressableScale,
  Screen,
  Surface,
  useSheetHeaderInset,
  useLayout,
  useTheme,
  type IconName,
  type ScrollPosition,
} from '@/ui';

/** What the questions are about, as the top of the screen says it, and the questions suggested for it. */
interface Page {
  /** The page of the notes they were asked from, whose notes are looked at first; none when about everything. */
  about: { pill: string; title: string; detail?: string } | null;
  introTitle: string;
  introMessage: string;
  starters: readonly { text: string; icon: IconName }[];
}

const icons = (texts: readonly string[], names: IconName[]) => texts.map((text, i) => ({ text, icon: names[i] ?? 'help-circle-outline' }));

function pageOf(catalog: Catalog, focus: AskFocus | null): Page {
  const chapter = chapterOfFocus(catalog, focus);
  const card = focus?.kind === 'card' ? catalog.card(focus.cardId) : undefined;
  const course = focus?.kind === 'course' ? catalog.course(focus.courseId) : undefined;
  const introMessage = t.ask.introMessage;
  if (chapter && card) {
    return {
      // Under the question: the chapter the card is in.
      about: { pill: t.ask.pageCard, title: questionLine(card), detail: `${chapter.title} · ${chapterLabel(chapter)}` },
      introMessage,
      introTitle: t.ask.introCardTitle,
      starters: icons(t.ask.cardStarters, ['bulb-outline', 'flask-outline', 'locate-outline', 'checkbox-outline']),
    };
  }
  if (chapter) {
    return {
      about: { pill: chapterLabel(chapter), title: chapter.title },
      introMessage,
      introTitle: t.ask.introTitle,
      starters: icons(t.ask.starters, ['list-outline', 'star-outline', 'checkbox-outline', 'bulb-outline']),
    };
  }
  if (course) {
    return {
      about: { pill: t.ask.pageCourse, title: course.title },
      introMessage,
      introTitle: t.ask.introCourseTitle,
      starters: icons(t.ask.courseStarters, ['book-outline', 'list-outline']),
    };
  }
  return { about: null, introTitle: t.ask.introAllTitle, introMessage: t.ask.introAllMessage, starters: [] };
}

/** Within this much of its end, the conversation counts as read to the end. */
const NEAR_END = 64;
/** Scrolled up this far from the end, it was moved to read something earlier. */
const LEFT_BEHIND = 200;

/**
 * Questions about the notes, in a sheet over the page they were asked from: /ask?chapterId=…,
 * ?cardId=…, ?courseId=…, or nothing for all of the notes. That page's notes are looked at first.
 */
export default function AskScreen() {
  const { chapterId, cardId, courseId } = useLocalSearchParams<AskParams>();
  const catalog = useCatalog();
  const focus = useMemo(() => focusOf({ chapterId, cardId, courseId }), [chapterId, cardId, courseId]);
  const page = pageOf(catalog, focus);
  const chat = useAskChat(focus);
  const code = useSyncStore((s) => s.code);
  const textScale = useSettings((s) => s.textScale);
  const theme = useTheme();
  const lift = useKeyboardLift();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  // No position yet: the first one reported is not a move.
  const position = useSharedValue<ScrollPosition>({ y: Number.NEGATIVE_INFINITY, toEnd: 0, height: 0 });
  // Where the content rests when it is not scrolled: on iOS, below the sheet's header. Never scrolled above that.
  const headerInset = useSheetHeaderInset();
  const rest = Platform.OS === 'ios' ? -headerInset : 0;
  const windowHeight = useLayout().height;
  // Whether the conversation keeps its newest line in view as it grows. Moving up to read stops that;
  // coming back to the end, or asking, starts it again. (The screen's own scrolling only ever moves down.)
  const following = useSharedValue(true);
  const { exchanges } = chat;

  useAnimatedReaction(
    () => position.value,
    (now, before) => {
      if (now.toEnd <= NEAR_END) following.set(true);
      // Only a move up, and a clear one: the layout settling as the screen opens moves the content a little too.
      else if (before && now.y < before.y && now.toEnd > LEFT_BEHIND) following.set(false);
    },
  );

  // When the keyboard raises the field, the conversation rises with it if its end is followed.
  useAnimatedReaction(
    () => lift.value,
    (now, before) => {
      if (before === null || now === before || !following.value) return;
      const { y, toEnd } = position.value;
      scrollTo(scrollRef, 0, Math.max(rest, y + now - before + Math.min(0, toEnd)), false);
    },
  );

  // The end of the conversation, or where it rests if it is shorter than the screen.
  const follow = (_width: number, contentHeight: number) => {
    if (exchanges.length === 0 || !following.get()) return;
    const height = position.get().height || windowHeight;
    scrollRef.current?.scrollTo({ y: Math.max(rest, contentHeight - height), animated: true });
  };

  const ask = (question: string) => {
    Keyboard.dismiss();
    following.set(true);
    chat.ask(question);
  };

  const confirmClear = () =>
    Alert.alert(t.ask.clearTitle, t.ask.clearMessage, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.ask.clearConfirm, style: 'destructive', onPress: chat.clear },
    ]);

  const connected = code != null;
  return (
    <Screen
      sheet
      bottomInset
      scrollRef={scrollRef}
      scrollPosition={position}
      onContentSizeChange={follow}
      footer={connected ? <Composer busy={chat.busy} onSend={ask} onStop={chat.stop} /> : undefined}
      footerLift={lift}>
      <Stack.Screen
        options={{
          title: t.ask.title,
          // The sheet's own way out, where the back button is on a page.
          headerLeft: () => (
            <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel={t.common.close} style={styles.headerButton}>
              <Icon name="close" size={22} tint={theme.colors.onScene} />
            </Pressable>
          ),
          headerRight:
            exchanges.length > 0
              ? () => (
                  <Pressable onPress={confirmClear} hitSlop={10} accessibilityRole="button" accessibilityLabel={t.ask.clear} style={styles.headerButton}>
                    <Icon name="trash-outline" size={20} tint={theme.colors.onScene} />
                  </Pressable>
                )
              : undefined,
        }}
      />
      {page.about ? (
        <View style={styles.about}>
          <View>
            <Pill label={page.about.pill} tone="primary" />
          </View>
          <AppText variant="title" weight="extrabold" adaptive bidi numberOfLines={3}>
            {page.about.title}
          </AppText>
          {page.about.detail ? (
            <AppText variant="caption" weight="semibold" color="textMuted" adaptive bidi numberOfLines={1}>
              {page.about.detail}
            </AppText>
          ) : null}
          <View style={styles.first}>
            <Icon name="locate" size={14} color="textMuted" adaptive />
            <AppText variant="caption" color="textMuted" adaptive>
              {t.ask.pageFirst}
            </AppText>
          </View>
        </View>
      ) : null}

      {!connected ? (
        <EmptyState
          icon="cloud-offline-outline"
          tone="neutral"
          title={t.ask.connectTitle}
          message={t.ask.connectMessage}
          actionLabel={t.ask.connect}
          // The sheet closes first: a page opened from inside it would be another sheet, with no way back.
          onAction={() => {
            router.back();
            router.push('/sync');
          }}
          fill
        />
      ) : exchanges.length === 0 ? (
        <Surface style={styles.intro}>
          <View style={styles.introHead}>
            <IconTile icon="chatbubbles" tone="primary" size={44} />
            <AppText variant="title" weight="extrabold" style={styles.flex}>
              {page.introTitle}
            </AppText>
          </View>
          <AppText color="textMuted">{page.introMessage}</AppText>
          {page.starters.length > 0 ? (
            <View style={styles.starters}>
              {page.starters.map((starter) => (
                <PressableScale
                  key={starter.text}
                  onPress={() => ask(starter.text)}
                  accessibilityRole="button"
                  style={[styles.starter, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.lg }]}>
                  <Icon name={starter.icon} size={19} color="primary" />
                  <AppText weight="medium" style={styles.flex}>
                    {starter.text}
                  </AppText>
                </PressableScale>
              ))}
            </View>
          ) : null}
          <AppText variant="caption" color="textFaint">
            {t.ask.caution}
          </AppText>
        </Surface>
      ) : (
        exchanges.map((exchange, i) => (
          <View key={exchange.id} style={styles.exchange}>
            <QuestionBubble text={exchange.question} scale={textScale} />
            <AnswerCard
              exchange={exchange}
              last={i === exchanges.length - 1}
              scale={textScale}
              onRetry={chat.retry}
              onMore={() => ask(t.ask.morePrompt)}
            />
          </View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerButton: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  about: { gap: 8 },
  first: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  intro: { gap: 14 },
  introHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  starters: { gap: 8 },
  starter: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  exchange: { gap: 10 },
});
