import { Stack, useLocalSearchParams } from 'expo-router';

import { decodeScope, scopeTitle } from '@/catalog/scope';
import { useNow } from '@/db/queries';
import { ReviewSession } from '@/features/flashcards/components/ReviewSession';
import { useCardStates, useNewCardsLeft } from '@/features/flashcards/hooks';
import type { SessionMode } from '@/features/flashcards/queue';
import { t } from '@/i18n/fa';
import { Loading } from '@/ui';

/** Route params: `scope` (see catalog/scope.ts) and `mode` ('due' or 'all'). */
export default function ReviewScreen() {
  const params = useLocalSearchParams<{ scope?: string; mode?: string }>();
  const scope = decodeScope(params.scope);
  const mode: SessionMode = params.mode === 'all' ? 'all' : 'due';
  const now = useNow();
  const states = useCardStates();
  const newLeft = useNewCardsLeft(now);
  const title = mode === 'all' ? t.review.cram : scopeTitle(scope, t.review.title);

  return (
    <>
      <Stack.Screen options={{ title }} />
      {states.data && newLeft !== undefined ? (
        // Keyed so switching mode starts a fresh session with the latest card states.
        <ReviewSession key={mode} scope={scope} mode={mode} initialStates={states.data} newLimit={newLeft} />
      ) : (
        <Loading />
      )}
    </>
  );
}
