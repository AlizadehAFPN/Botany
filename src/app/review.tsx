import { Stack, useLocalSearchParams } from 'expo-router';

import { decodeScope, scopeTitle } from '@/catalog/scope';
import { useCatalog } from '@/catalog/store';
import { useNow } from '@/db/queries';
import { ReviewSession } from '@/features/flashcards/components/ReviewSession';
import { useCardStates, useNewCardRules } from '@/features/flashcards/hooks';
import type { SessionMode } from '@/features/flashcards/queue';
import { t } from '@/i18n/fa';
import { Loading } from '@/ui';

/** Route params: `scope` (see catalog/scope.ts) and `mode` ('due' or 'all'). */
export default function ReviewScreen() {
  const catalog = useCatalog();
  const params = useLocalSearchParams<{ scope?: string; mode?: string }>();
  const scope = decodeScope(catalog, params.scope);
  const mode: SessionMode = params.mode === 'all' ? 'all' : 'due';
  const now = useNow();
  const states = useCardStates();
  const rules = useNewCardRules(now);
  // The header names what is being studied; in free practice a pill beside the progress line says so.
  const title = scopeTitle(catalog, scope, mode === 'all' ? t.review.cram : t.review.title);

  return (
    <>
      <Stack.Screen options={{ title }} />
      {states.data && rules ? (
        // Keyed so switching mode starts a fresh session with the latest card states.
        <ReviewSession
          key={mode}
          scope={scope}
          mode={mode}
          initialStates={states.data}
          newLimit={rules.newLimit}
          allowNew={rules.allowNew}
        />
      ) : (
        <Loading />
      )}
    </>
  );
}
