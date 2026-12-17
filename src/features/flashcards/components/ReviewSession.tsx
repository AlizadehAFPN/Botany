import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { scopeChapterIds, type Scope } from '@/catalog/scope';
import { useInvalidateProgress } from '@/db/queries';
import { t } from '@/i18n/fa';
import { faDigits, timestamp } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { AppText, Button, EmptyState, ProgressBar, Screen, StatTile } from '@/ui';

import { nextDueText } from '../labels';
import { buildQueue, comesBackInSession, nextDueTime, requeue, type SessionMode } from '../queue';
import { scheduler, type CardSchedule, type Rating } from '../scheduler';
import { recordReview } from '../storage';
import { FlashcardView } from './FlashcardView';
import { RatingBar } from './RatingBar';

interface SessionState {
  queue: string[];
  index: number;
  revealed: boolean;
  states: Map<string, CardSchedule>;
  tally: Record<Rating, number>;
  shownAt: number;
  /** When the next scheduled card becomes due; shown when nothing is due now. */
  nextDue: string | null;
}

export interface ReviewSessionProps {
  scope: Scope;
  mode: SessionMode;
  /** Card states when the session starts; the session keeps its own copy afterwards. */
  initialStates: ReadonlyMap<string, CardSchedule>;
  newLimit: number;
}

export function ReviewSession({ scope, mode, initialStates, newLimit }: ReviewSessionProps) {
  const db = useSQLiteContext();
  const invalidate = useInvalidateProgress();

  const [session, setSession] = useState<SessionState>(() => {
    const now = Date.now();
    const cardIds = catalog.cardsIn(scopeChapterIds(scope)).map((c) => c.id);
    const nextDue = nextDueTime(cardIds, initialStates);
    return {
      queue: buildQueue({ cardIds, states: initialStates, now, mode, newLimit }),
      index: 0,
      revealed: false,
      states: new Map(initialStates),
      tally: { 1: 0, 2: 0, 3: 0, 4: 0 },
      shownAt: now,
      nextDue: nextDue === null ? null : nextDueText(nextDue, now),
    };
  });
  const [now, setNow] = useState(() => Date.now());

  const cardId = session.queue[session.index];
  const card = cardId ? catalog.card(cardId) : undefined;
  const current = cardId ? (session.states.get(cardId) ?? null) : null;

  const reveal = () => {
    haptics.tap();
    setNow(Date.now());
    setSession((s) => ({ ...s, revealed: true }));
  };

  const rate = (rating: Rating) => {
    if (!cardId) return;
    // Through `timestamp()` rather than Date.now(): the compiler cannot tell that
    // scheduler.review is pure and would flag the time as leaking into render.
    const at = timestamp();
    const next = scheduler.review(current, rating, at);
    // Free practice only brings a forgotten card back once; it never touches the schedule.
    const comesBack = mode === 'all' ? rating === 1 : comesBackInSession(next, at);
    if (rating === 1) haptics.impact();
    else haptics.tap();

    // A plain update (not an updater function): updaters run during render and must stay pure.
    const states = new Map(session.states);
    if (mode === 'due') states.set(cardId, next);
    setSession({
      ...session,
      states,
      queue: comesBack ? requeue(session.queue, session.index, cardId, rating === 1 ? 2 : 5) : session.queue,
      index: session.index + 1,
      revealed: false,
      tally: { ...session.tally, [rating]: session.tally[rating] + 1 },
      shownAt: at,
    });

    // Free practice is extra repetition: it must not push scheduled reviews earlier or later.
    if (mode === 'all') return;
    recordReview(db, {
      cardId,
      schedule: next,
      rating,
      wasNew: current === null,
      reviewedAt: at,
      durationMs: at - session.shownAt,
    })
      .then(invalidate)
      .catch((e) => console.warn('Failed to save review', e));
  };

  if (session.queue.length === 0) {
    const hasCards = catalog.cardsIn(scopeChapterIds(scope)).length > 0;
    return (
      <Screen bottomInset>
        <EmptyState
          icon={hasCards ? 'checkmark-done-circle' : 'albums-outline'}
          title={hasCards ? t.review.nothingDue : t.review.noCards}
          message={hasCards ? t.review.nothingDueMessage(session.nextDue) : undefined}
          actionLabel={hasCards && mode === 'due' ? t.review.reviewAll : undefined}
          onAction={() => router.setParams({ mode: 'all' })}
        />
      </Screen>
    );
  }

  if (!card) {
    const reviewed = Object.values(session.tally).reduce((a, b) => a + b, 0);
    return (
      <Screen bottomInset footer={<Button label={t.common.done} size="lg" onPress={() => router.back()} fullWidth />}>
        <EmptyState icon="trophy" title={t.review.finishedTitle} message={t.review.finishedMessage(reviewed)} />
        <View style={styles.tally}>
          <StatTile label={t.review.ratings[1]} value={faDigits(session.tally[1])} icon="refresh" color="danger" />
          <StatTile label={t.review.ratings[2]} value={faDigits(session.tally[2])} icon="hourglass" color="warning" />
          <StatTile label={t.review.ratings[3]} value={faDigits(session.tally[3])} icon="checkmark" color="success" />
          <StatTile label={t.review.ratings[4]} value={faDigits(session.tally[4])} icon="flash" color="info" />
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      bottomInset
      footer={
        session.revealed ? (
          mode === 'all' ? (
            <RatingBar onRate={rate} hint={t.review.practiceHint} />
          ) : (
            <RatingBar preview={scheduler.preview(current, now)} now={now} onRate={rate} />
          )
        ) : (
          <Button label={t.review.showAnswer} size="lg" icon="eye" onPress={reveal} fullWidth />
        )
      }>
      <View style={styles.progress}>
        <View style={styles.flex}>
          <ProgressBar value={session.index / session.queue.length} />
        </View>
        <AppText variant="caption" color="textMuted">
          {t.review.progress(session.index + 1, session.queue.length)}
        </AppText>
      </View>
      <FlashcardView
        key={`${cardId}-${session.index}`}
        card={card}
        revealed={session.revealed}
        isNew={current === null}
        isLearning={current !== null && scheduler.isLearning(current)}
        onReveal={reveal}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tally: { flexDirection: 'row', gap: 8 },
});
