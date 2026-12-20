import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { encodeScope } from '@/catalog/scope';
import { useCatalog } from '@/catalog/store';
import { useCardsAwaitingRead, useScopeWaiting } from '@/features/flashcards/hooks';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { AppText, Button, SegmentedControl, Surface } from '@/ui';

import { hasHelperCards, volumeScope, type Volume } from '../shelf';

type Flavour = 'full' | 'core';

/**
 * A volume's own learning and review: what waits in it today, free practice, an exam from it.
 * The professor's notes carry helper cards from the books, so there the review has two
 * flavours: everything («جامع»: the notes with what the books add), or the notes alone.
 * Nothing while the volume has no cards.
 */
export function BookStudy({ volume, now }: { volume: Volume; now: number }) {
  const catalog = useCatalog();
  const twoWays = hasHelperCards(catalog, volume);
  const [flavour, setFlavour] = useState<Flavour>('full');
  const core = twoWays && flavour === 'core';
  const scope = encodeScope(volumeScope(volume, core));
  const waiting = useScopeWaiting(scope, now);
  const awaiting = useCardsAwaitingRead(volume.chapterIds);
  if (!waiting || waiting.total === 0) return null;

  const count = waiting.due + waiting.fresh;
  const breakdown = [waiting.due > 0 ? t.today.waitingDue(waiting.due) : null, waiting.fresh > 0 ? t.today.newAvailable(waiting.fresh) : null]
    .filter(Boolean)
    .join(t.common.sep);
  const start = (mode: 'due' | 'all') => router.push({ pathname: '/review', params: { scope, mode } });
  return (
    <Surface style={styles.card}>
      {twoWays ? (
        <>
          <SegmentedControl
            options={[
              { value: 'full', label: t.book.flavours.full },
              { value: 'core', label: t.book.flavours.core },
            ]}
            value={flavour}
            onChange={setFlavour}
          />
          <AppText variant="caption" color="textMuted">
            {t.book.flavourHint[flavour]}
          </AppText>
        </>
      ) : null}
      {/* With nothing waiting, the chapter to read (the card below) is the next step: no big button competes with it. */}
      {count > 0 ? <Button label={t.book.review(count)} icon="play" size="lg" onPress={() => start('due')} /> : null}
      <View style={styles.row}>
        <Button label={t.library.practiceCourse} icon="shuffle" variant="tonal" onPress={() => start('all')} style={styles.flex} />
        {features.exams ? (
          <Button
            label={t.book.exam}
            icon="checkbox"
            variant="outline"
            // An exam is built from chapters: it covers the volume whichever flavour is picked.
            onPress={() => router.push({ pathname: '/exam/new', params: { scope: encodeScope(volumeScope(volume)) } })}
            style={styles.flex}
          />
        ) : null}
      </View>
      <AppText variant="caption" color="textMuted" align="center">
        {count > 0 ? breakdown : awaiting ? t.book.afterReading(waiting.total) : t.book.upToDate}
      </AppText>
    </Surface>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
});
