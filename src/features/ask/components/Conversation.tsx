/** The pieces of a conversation about a chapter: the question, the answer, and the field to ask in. */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { t } from '@/i18n/fa';
import { haptics } from '@/lib/haptics';
import { RichContent } from '@/ui/rich/RichContent';
import { AppText, Button, elevation, Icon, PressableScale, smooth, Surface, useTheme, type IconName } from '@/ui';

import { answerBlocks } from '../answer';
import { allowanceReturnsAt, clockTime, closeOpenMarks, MAX_QUESTION, type Exchange } from '../text';

/** The question, in a green bubble on the end side, as a message one has sent. */
export function QuestionBubble({ text, scale }: { text: string; scale: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.bubble, smooth, { backgroundColor: theme.colors.primary, borderRadius: theme.radius.xl }, elevation(theme, 'sm')]}>
      <AppText color="onPrimary" weight="medium" bidi scale={scale} selectable>
        {text}
      </AppText>
    </View>
  );
}

/** The answer on a sheet of paper: written out while it arrives, then what became of it. */
export function AnswerCard({
  exchange,
  last,
  scale,
  onRetry,
  onMore,
}: {
  exchange: Exchange;
  /** Only the newest answer can be asked again or continued. */
  last: boolean;
  scale: number;
  onRetry: () => void;
  onMore: () => void;
}) {
  const { status } = exchange;
  const writing = status === 'waiting' || status === 'writing';
  const blocks = useMemo(() => answerBlocks(writing ? closeOpenMarks(exchange.answer) : exchange.answer), [exchange.answer, writing]);
  const written = exchange.answer.trim().length > 0;
  return (
    <Surface style={styles.answer}>
      {written ? <RichContent blocks={blocks} scale={scale} /> : null}
      {writing ? <TypingDots /> : null}
      {status === 'stopped' ? <Note icon="stop-circle-outline" color="textFaint" text={t.ask.stopped} /> : null}
      {status === 'done' && exchange.cut ? (
        <View style={styles.after}>
          <Note icon="cut-outline" color="warning" text={t.ask.cut} />
          {last ? <Button label={t.ask.more} icon="arrow-down" variant="tonal" size="sm" onPress={onMore} style={styles.action} /> : null}
        </View>
      ) : null}
      {status === 'failed' ? (
        <View style={styles.after}>
          <Note
            icon="alert-circle"
            color="danger"
            text={exchange.error === 'limit' ? t.ask.errors.limit(clockTime(allowanceReturnsAt(new Date()))) : t.ask.errors[exchange.error ?? 'server']}
          />
          {last && exchange.error !== 'limit' && exchange.error !== 'invalid_code' ? (
            <Button label={t.ask.retry} icon="refresh" variant="tonal" size="sm" onPress={onRetry} style={styles.action} />
          ) : null}
        </View>
      ) : null}
    </Surface>
  );
}

function Note({ icon, color, text }: { icon: IconName; color: 'textFaint' | 'warning' | 'danger'; text: string }) {
  return (
    <View style={styles.note}>
      <Icon name={icon} size={17} color={color} />
      <AppText variant="caption" weight="medium" color={color === 'textFaint' ? 'textMuted' : color} style={styles.flex}>
        {text}
      </AppText>
    </View>
  );
}

/** Three dots that rise and fall in turn: the answer is on its way. */
function TypingDots() {
  const theme = useTheme();
  return (
    <View style={styles.dots} accessibilityRole="progressbar" accessibilityLabel={t.ask.title}>
      {[0, 1, 2].map((i) => (
        <Dot key={i} delay={i * 160} color={theme.colors.primary} />
      ))}
    </View>
  );
}

function Dot({ delay, color }: { delay: number; color: string }) {
  const lit = useSharedValue(0);
  useEffect(() => {
    lit.set(withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 360 }), withTiming(0, { duration: 360 })), -1)));
    return () => cancelAnimation(lit);
  }, [delay, lit]);
  const style = useAnimatedStyle(() => ({ opacity: 0.3 + 0.7 * lit.value, transform: [{ translateY: -3 * lit.value }] }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

/** Where a question is written. While an answer is being written, its button stops it instead. */
export function Composer({ busy, onSend, onStop }: { busy: boolean; onSend: (question: string) => void; onStop: () => void }) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const ready = text.trim().length > 0;
  const live = busy || ready;
  const send = () => {
    if (!ready || busy) return;
    haptics.tap();
    onSend(text);
    setText('');
  };
  return (
    <View style={styles.composer}>
      <View
        style={[
          styles.field,
          smooth,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius.xl },
          elevation(theme, 'sm'),
        ]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={t.ask.placeholder}
          placeholderTextColor={theme.colors.textFaint}
          multiline
          maxLength={MAX_QUESTION}
          // Return sends; a long question still wraps onto more lines by itself.
          submitBehavior="submit"
          returnKeyType="send"
          onSubmitEditing={send}
          accessibilityLabel={t.ask.placeholder}
          style={[styles.input, { color: theme.colors.text, fontFamily: theme.fonts.regular, fontSize: theme.type.body.fontSize }]}
        />
      </View>
      <PressableScale
        onPress={busy ? onStop : send}
        disabled={!live}
        pressedScale={0.9}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={busy ? t.ask.stop : t.ask.send}
        accessibilityState={{ disabled: !live }}
        style={[styles.send, { backgroundColor: live ? theme.colors.primary : theme.colors.surfaceMuted, borderColor: theme.colors.border }]}>
        <Icon name={busy ? 'stop' : 'arrow-up'} size={busy ? 18 : 22} tint={live ? theme.colors.onPrimary : theme.colors.textFaint} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bubble: { alignSelf: 'flex-end', maxWidth: '86%', paddingHorizontal: 16, paddingVertical: 10, borderBottomEndRadius: 8 },
  answer: { gap: 12 },
  after: { gap: 10 },
  action: { alignSelf: 'flex-start' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 22, paddingHorizontal: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  field: { flex: 1, borderWidth: 1, minHeight: 48, justifyContent: 'center' },
  // The field follows the app's direction; what is typed in it finds its own.
  input: { maxHeight: 132, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, textAlign: 'right' },
  send: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
