import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useCardCounts, useNewCardsToday } from '@/features/flashcards/hooks';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { Button, useLayout } from '@/ui';

export interface StudyActionsProps {
  /** The chapters these actions cover. */
  chapterIds: readonly string[];
  /** The same chapters as a route param (see catalog/scope.ts). */
  scope: string;
  now: number;
  /** The label of the exam button: it names what the exam is made from ("از این درس"، "از این بخش"). */
  examLabel: string;
}

/**
 * What can be done with the cards of a course or a part: review what waits today, practise
 * freely, or build an exam from it. Nothing while it has no cards.
 */
export function StudyActions({ chapterIds, scope, now, examLabel }: StudyActionsProps) {
  const layout = useLayout();
  const counts = useCardCounts(chapterIds, now);
  const fresh = useNewCardsToday(chapterIds, now) ?? 0;
  if (!counts || counts.total === 0) return null;
  const waiting = counts.due + fresh;
  // One wide column on a tablet held upright: the buttons share a row instead of each spanning it.
  const row = layout.size === 'medium';
  const review = (
    <Button
      label={waiting > 0 ? t.library.reviewCount(waiting) : t.library.reviewCourse}
      icon="play"
      size="lg"
      onPress={() => router.push({ pathname: '/review', params: { scope, mode: 'due' } })}
      style={row ? styles.lead : undefined}
    />
  );
  const others = (
    <>
      <Button
        label={t.library.practiceCourse}
        icon="shuffle"
        variant="tonal"
        size={row ? 'lg' : 'md'}
        onPress={() => router.push({ pathname: '/review', params: { scope, mode: 'all' } })}
        style={styles.flex}
      />
      {features.exams ? (
        <Button
          label={examLabel}
          icon="checkbox"
          variant="outline"
          size={row ? 'lg' : 'md'}
          onPress={() => router.push({ pathname: '/exam/new', params: { scope } })}
          style={styles.flex}
        />
      ) : null}
    </>
  );
  if (row) {
    return (
      <View style={styles.actionRow}>
        {review}
        {others}
      </View>
    );
  }
  return (
    <View style={styles.actions}>
      {review}
      <View style={styles.actionRow}>{others}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lead: { flex: 1.5 },
  actions: { gap: 10 },
  actionRow: { flexDirection: 'row', gap: 10 },
});
