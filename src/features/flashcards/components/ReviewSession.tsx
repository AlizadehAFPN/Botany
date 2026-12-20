import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import { scopeChapterIds, type Scope } from '@/catalog/scope';
import { useInvalidateProgress } from '@/db/queries';
import { useAskFocus } from '@/features/ask/focus';
import { useCanEdit } from '@/features/editing/access';
import { t } from '@/i18n/fa';
import { faDigits, timestamp } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { AppText, Button, EmptyState, Glyph, HeroCard, lowered, Pill, ProgressBar, Screen, SunDial, Surface, useLayout, useTheme } from '@/ui';

import { questionMarkdown } from '../../../../packages/content-core/src/question';
import { scheduleBeforeExam } from '../deadline';
import { useExamStartOfCard, useScheduler } from '../hooks';
import { nextDueText } from '../labels';
import { buildQueue, comesBackInSession, nextDueTime, requeue, type NewLimit, type SessionMode } from '../queue';
import { RATINGS, type CardSchedule, type Rating } from '../scheduler';
import { recordReview } from '../storage';
import { FlashcardView } from './FlashcardView';
import { PRACTICE_RATINGS, RATING_COLORS, RatingBar } from './RatingBar';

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
  /** New cards still allowed today, per course (see useNewCardRules). */
  newLimit: NewLimit;
  /** Whether a never-seen card may come: its chapter is marked read (see useNewCardRules). */
  allowNew: (cardId: string) => boolean;
}

export function ReviewSession({ scope, mode, initialStates, newLimit, allowNew }: ReviewSessionProps) {
  const catalog = useCatalog();
  const db = useSQLiteContext();
  const theme = useTheme();
  const layout = useLayout();
  // On a tall tablet window the card, with its progress line, sits a little lower: nearer the middle of the screen than its top edge.
  const lower = lowered(layout);
  const invalidate = useInvalidateProgress();
  const scheduler = useScheduler();
  const canEdit = useCanEdit();
  const examStartOfCard = useExamStartOfCard();

  const [session, setSession] = useState<SessionState>(() => {
    const now = Date.now();
    const cardIds = catalog.cardsIn(scopeChapterIds(catalog, scope)).map((c) => c.id);
    const nextDue = nextDueTime(cardIds, initialStates);
    return {
      queue: buildQueue({ cardIds, states: initialStates, now, mode, newLimit, allowNew, courseOf: (id) => catalog.card(id)?.courseId }),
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
  // A question asked now is most likely about the card on screen.
  useAskFocus(card ? { kind: 'card', cardId: card.id } : null);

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
    // FSRS's schedule, with the next review kept before the course's exam (deadline.ts).
    const next = scheduleBeforeExam(cardId, scheduler.review(current, rating, at), examStartOfCard(cardId), at);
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
    const hasCards = catalog.cardsIn(scopeChapterIds(catalog, scope)).length > 0;
    return (
      <Screen bottomInset width="narrow" contentStyle={{ paddingTop: lower }}>
        <EmptyState
          glyph={hasCards ? 'sprout' : 'seed-outline'}
          tone={hasCards ? 'primary' : 'neutral'}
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
      <Screen
        bottomInset
        width="narrow"
        contentStyle={{ paddingTop: lower }}
        footer={<Button label={t.common.done} size="lg" onPress={() => router.back()} fullWidth />}>
        <Finished reviewed={reviewed} tally={session.tally} practice={mode === 'all'} />
      </Screen>
    );
  }

  return (
    <Screen
      bottomInset
      width="narrow"
      footer={
        session.revealed ? (
          mode === 'all' ? (
            <RatingBar practice onRate={rate} hint={t.review.practiceHint} />
          ) : (
            <RatingBar preview={previewBeforeExam(cardId, scheduler.preview(current, now), examStartOfCard(cardId), now)} now={now} onRate={rate} />
          )
        ) : (
          <Button label={t.review.showAnswer} size="lg" icon="eye" onPress={reveal} fullWidth />
        )
      }>
      <View style={[styles.progress, { marginTop: lower }]}>
        {mode === 'all' ? <Pill label={t.review.cram} tone="accent" icon="shuffle" size="sm" /> : null}
        <View style={styles.flex}>
          <ProgressBar value={session.index / session.queue.length} height={7} tint={theme.colors.onSceneAccent} track={theme.colors.sceneTrack} />
        </View>
        <AppText variant="caption" weight="semibold" color="textMuted" adaptive>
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
        // Codes the panel lets edit get a pencil on questions the editor can write back exactly.
        onEdit={
          canEdit && questionMarkdown(card.front) !== null
            ? () => router.push({ pathname: '/edit-question', params: { cardId: card.id } })
            : undefined
        }
      />
    </Screen>
  );
}

/** What each rating would give, as `rate` will store it: before the exam. */
function previewBeforeExam(
  cardId: string,
  preview: Record<Rating, CardSchedule>,
  examStart: number | null,
  now: number,
): Record<Rating, CardSchedule> {
  return {
    1: scheduleBeforeExam(cardId, preview[1], examStart, now),
    2: scheduleBeforeExam(cardId, preview[2], examStart, now),
    3: scheduleBeforeExam(cardId, preview[3], examStart, now),
    4: scheduleBeforeExam(cardId, preview[4], examStart, now),
  };
}

/** The end of a session: a full sun, and how the answers went. */
function Finished({ reviewed, tally, practice }: { reviewed: number; tally: Record<Rating, number>; practice: boolean }) {
  const theme = useTheme();
  // Free practice has two answers; known first, as the bar reads from what went well.
  const parts = practice ? [...PRACTICE_RATINGS].reverse() : RATINGS.map((rating) => ({ rating, label: t.review.ratings[rating] }));
  return (
    <>
      <HeroCard pattern="rings" seed={3} style={styles.finished}>
        <SunDial value={1} size={128} color={theme.colors.accentBright} trackColor="rgba(255, 255, 255, 0.22)" rays={36} weight={3}>
          <Glyph name="flower-tulip" size={42} color="onHero" />
        </SunDial>
        <AppText variant="headline" weight="extrabold" color="onHero" align="center">
          {practice ? t.review.practiceFinishedTitle : t.review.finishedTitle}
        </AppText>
        <AppText color="onHeroMuted" align="center">
          {practice ? t.review.practiceFinishedMessage(reviewed) : t.review.finishedMessage(reviewed)}
        </AppText>
      </HeroCard>
      <Surface style={styles.result}>
        <AppText weight="bold">{t.review.sessionResult}</AppText>
        <View style={[styles.bar, { backgroundColor: theme.colors.surfaceMuted }]}>
          {parts.map(({ rating }) =>
            tally[rating] > 0 ? (
              <View key={rating} style={[styles.barPart, { flex: tally[rating], backgroundColor: theme.colors[RATING_COLORS[rating].fg] }]} />
            ) : null,
          )}
        </View>
        <View style={styles.tally}>
          {parts.map(({ rating, label }) => (
            <View key={rating} style={styles.tallyItem}>
              <View style={styles.tallyValue}>
                <View style={[styles.dot, { backgroundColor: theme.colors[RATING_COLORS[rating].fg] }]} />
                <AppText variant="title" weight="extrabold">
                  {faDigits(tally[rating])}
                </AppText>
              </View>
              <AppText variant="caption" color="textMuted">
                {label}
              </AppText>
            </View>
          ))}
        </View>
      </Surface>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  finished: { alignItems: 'center', gap: 6, paddingVertical: 32 },
  result: { gap: 14 },
  bar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  barPart: { minWidth: 5, borderRadius: 2 },
  tally: { flexDirection: 'row', gap: 8 },
  tallyItem: { flex: 1 },
  tallyValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
