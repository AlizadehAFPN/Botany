import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import { useCardCounts, useNewCardsToday, useTodayReviewStats } from '@/features/flashcards/hooks';
import { t } from '@/i18n/fa';
import { faDigits, faPercent } from '@/lib/format';
import { AppText, Button, Glyph, HeroCard, HeroChip, SunDial, useTheme } from '@/ui';

const startReview = (mode: 'due' | 'all') => router.push({ pathname: '/review', params: { scope: 'all', mode } });

/**
 * The card the day is built around: how many cards wait today (reviews and new ones
 * together), a sun dial that fills as the day's work gets done, and the one button that starts it.
 */
export function ReviewHero({ now }: { now: number }) {
  const catalog = useCatalog();
  const theme = useTheme();
  const chapterIds = catalog.allChapterIds();
  const counts = useCardCounts(chapterIds, now);
  const fresh = useNewCardsToday(chapterIds, now);
  const today = useTodayReviewStats(now);

  if (!counts || fresh === undefined) return <HeroCard style={styles.placeholder}>{null}</HeroCard>;

  const done = today.data?.reviews ?? 0;
  const waiting = counts.due + fresh;
  const share = done + waiting > 0 ? done / (done + waiting) : 1;
  const dial = (children: React.ReactNode) => (
    <SunDial value={share} size={112} color={theme.colors.accentBright} trackColor="rgba(255, 255, 255, 0.22)" rays={36} weight={3}>
      {children}
    </SunDial>
  );

  if (waiting === 0) {
    return (
      <HeroCard pattern="rings" seed={2}>
        <View style={styles.top}>
          <View style={styles.lead}>
            <HeroChip label={t.today.reviewTitle} glyph="cards-outline" />
            <AppText variant="headline" weight="extrabold" color="onHero" style={styles.doneTitle}>
              {counts.total === 0 ? t.today.noCardsYet : t.today.caughtUpTitle}
            </AppText>
            {counts.total > 0 ? (
              <AppText variant="label" color="onHeroMuted">
                {done > 0 ? t.today.caughtUpMessage(done) : t.today.allCaughtUp}
              </AppText>
            ) : null}
          </View>
          {dial(<Glyph name={counts.total === 0 ? 'seed-outline' : 'check-bold'} size={34} color="onHero" />)}
        </View>
        {counts.total > 0 ? (
          <Button label={t.today.freePractice} variant="onHero" icon="shuffle" onPress={() => startReview('all')} style={styles.action} />
        ) : null}
      </HeroCard>
    );
  }

  // One number for the day: reviews that have come due and the new cards a session would bring in.
  const breakdown = [counts.due > 0 ? t.today.waitingDue(counts.due) : null, fresh > 0 ? t.today.newAvailable(fresh) : null]
    .filter(Boolean)
    .join(t.common.sep);
  return (
    <HeroCard>
      <View style={styles.top}>
        <View style={styles.lead}>
          <HeroChip label={t.today.reviewTitle} glyph="cards-outline" />
          <AppText variant="hero" weight="extrabold" color="onHero" style={styles.number}>
            {faDigits(waiting)}
          </AppText>
          <AppText variant="title" weight="bold" color="onHero">
            {t.today.waitingLabel}
          </AppText>
          <AppText variant="label" color="onHeroMuted">
            {breakdown}
          </AppText>
        </View>
        {dial(
          done > 0 ? (
            <>
              <AppText variant="title" weight="extrabold" color="onHero">
                {faPercent(share)}
              </AppText>
              <AppText variant="caption" color="onHeroMuted" style={styles.dialCaption}>
                {t.today.dialCaption}
              </AppText>
            </>
          ) : (
            <Glyph name="sprout" size={36} color="onHero" />
          ),
        )}
      </View>
      <Button
        label={done > 0 ? t.today.continueReview : t.today.startReview}
        variant="onHero"
        size="lg"
        icon="play"
        onPress={() => startReview('due')}
        style={styles.action}
      />
    </HeroCard>
  );
}

const styles = StyleSheet.create({
  placeholder: { height: 262 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  lead: { flex: 1, alignItems: 'flex-start' },
  number: { marginTop: 6, marginBottom: -6 },
  doneTitle: { marginTop: 10 },
  dialCaption: { marginTop: -6 },
  action: { marginTop: 20 },
});
