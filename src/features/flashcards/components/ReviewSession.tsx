import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import { scopeCards, type Scope } from '@/catalog/scope';
import { useInvalidateProgress } from '@/db/queries';
import { useAskFocus } from '@/features/ask/focus';
import { useCanEdit } from '@/features/editing/access';
import { t } from '@/i18n/fa';
import { faDigits, timestamp } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { cardPlace } from '@/features/search/cardPlace';
import { encodeTarget } from '@/features/search/passages';
import { AppText, Button, EmptyState, Glyph, HeroCard, Icon, lowered, Pill, PressableScale, ProgressBar, Screen, SunDial, Surface, useLayout, useTheme } from '@/ui';

import { questionMarkdown } from '../../../../packages/content-core/src/question';
import { scheduleBeforeExam } from '../deadline';
import { useExamStartOfCard, useScheduler } from '../hooks';
import { nextDueText } from '../labels';
import { buildQueue, comesBackInSession, nextDueTime, peekNewer, peekOlder, requeue, type NewLimit, type SessionMode } from '../queue';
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
  /** The answers given so far, in order: what can be looked back at. */
  answers: Answer[];
  /** Which answer is being looked back at (see peekOlder); null when on the card to answer. */
  peek: number | null;
  /** When the looking back began: that time is not spent on the waiting card. */
  peekedAt: number;
}

interface Answer {
  cardId: string;
  rating: Rating;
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
    const cardIds = scopeCards(catalog, scope).map((c) => c.id);
    const nextDue = nextDueTime(cardIds, initialStates);
    return {
      queue: buildQueue({ cardIds, states: initialStates, now, mode, newLimit, allowNew, courseOf: (id) => catalog.card(id)?.courseId }),
      index: 0,
      revealed: false,
      states: new Map(initialStates),
      tally: { 1: 0, 2: 0, 3: 0, 4: 0 },
      shownAt: now,
      nextDue: nextDue === null ? null : nextDueText(nextDue, now),
      answers: [],
      peek: null,
      peekedAt: now,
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
      answers: [...session.answers, { cardId, rating }],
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

  /** Looks back one answer further; read-only, the session waits where it is. */
  const older = () => {
    haptics.tap();
    const at = timestamp();
    setSession({ ...session, peek: peekOlder(session.peek, session.answers.length), peekedAt: session.peek === null ? at : session.peekedAt });
  };
  /** Steps forward again; past the last answer is the present, and the waiting card's clock runs on from there. */
  const newer = (toPresent = false) => {
    haptics.tap();
    const peek = toPresent ? null : peekNewer(session.peek, session.answers.length);
    const at = timestamp();
    setSession({ ...session, peek, shownAt: peek === null ? session.shownAt + (at - session.peekedAt) : session.shownAt });
  };
  /** The card's chapter, at the passage the card comes from (search/cardPlace.ts) when one is found. */
  const openLesson = (id: string) => {
    const place = catalog.card(id);
    if (!place || !catalog.chapter(place.chapterId)) return;
    const target = cardPlace(catalog, place);
    router.push({
      pathname: '/chapter/[chapterId]',
      params: { chapterId: place.chapterId, peek: '1', ...(target ? { focus: encodeTarget(target) } : null) },
    });
  };

  const peeked = session.peek !== null ? session.answers[session.peek] : undefined;
  const peekedCard = peeked ? catalog.card(peeked.cardId) : undefined;
  if (session.peek !== null && peeked && peekedCard) {
    const count = session.answers.length;
    const label = mode === 'all' ? PRACTICE_RATINGS.find((r) => r.rating === peeked.rating)?.label : t.review.ratings[peeked.rating];
    return (
      <Screen
        bottomInset
        width="narrow"
        footer={
          <View style={styles.peekFooter}>
            {count > 1 ? (
              <View style={styles.peekSteps}>
                <Button label={t.review.older} icon="arrow-back" variant="tonal" disabled={session.peek === 0} onPress={older} style={styles.flex} />
                <Button label={t.review.newer} variant="tonal" disabled={session.peek === count - 1} onPress={() => newer()} style={styles.flex} />
              </View>
            ) : null}
            <Button label={card ? t.review.backToCurrent : t.review.backToResult} size="lg" icon="return-down-back" onPress={() => newer(true)} fullWidth />
          </View>
        }>
        <View style={[styles.peekHead, { marginTop: lower }]}>
          <View style={styles.progress}>
            <Pill label={t.review.previous} tone="accent" icon="time-outline" size="sm" />
            <AppText variant="caption" weight="semibold" color="textMuted" adaptive style={styles.flex}>
              {t.review.peekPlace(session.peek + 1, count)}
            </AppText>
            {label ? (
              <View style={[styles.answer, { backgroundColor: theme.colors[RATING_COLORS[peeked.rating].bg] }]}>
                <AppText variant="caption" weight="bold" style={{ color: theme.colors[RATING_COLORS[peeked.rating].fg] }}>
                  {t.review.yourAnswer(label)}
                </AppText>
              </View>
            ) : null}
          </View>
          <AppText variant="caption" color="textMuted" adaptive>
            {t.review.peekHint}
          </AppText>
        </View>
        <FlashcardView
          key={`peek-${session.peek}`}
          card={peekedCard}
          revealed
          isNew={false}
          isLearning={false}
          onReveal={noop}
          onOpenLesson={() => openLesson(peekedCard.id)}
        />
      </Screen>
    );
  }

  if (session.queue.length === 0) {
    const hasCards = scopeCards(catalog, scope).length > 0;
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
        {session.answers.length > 0 ? <Button label={t.review.seeSession} icon="albums-outline" variant="onHero" onPress={older} /> : null}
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
        {session.answers.length > 0 ? (
          <PressableScale
            onPress={older}
            pressedScale={0.94}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t.review.previous}
            style={[styles.back, { backgroundColor: theme.colors.heroChip, borderColor: theme.colors.heroEdge }]}>
            <Icon name="arrow-back" size={14} tint={theme.colors.onScene} />
            <AppText variant="caption" weight="bold" adaptive>
              {t.review.previous}
            </AppText>
          </PressableScale>
        ) : null}
      </View>
      <FlashcardView
        key={`${cardId}-${session.index}`}
        card={card}
        revealed={session.revealed}
        isNew={current === null}
        isLearning={current !== null && scheduler.isLearning(current)}
        onReveal={reveal}
        onOpenLesson={() => openLesson(card.id)}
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

function noop() {}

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
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  peekHead: { gap: 6 },
  peekFooter: { gap: 10 },
  peekSteps: { flexDirection: 'row', gap: 10 },
  answer: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  finished: { alignItems: 'center', gap: 6, paddingVertical: 32 },
  result: { gap: 14 },
  bar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  barPart: { minWidth: 5, borderRadius: 2 },
  tally: { flexDirection: 'row', gap: 8 },
  tallyItem: { flex: 1 },
  tallyValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
