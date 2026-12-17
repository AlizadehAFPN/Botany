import { Redirect, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';

import { queryKeys } from '@/db/queries';
import { ExamRunner } from '@/features/quiz/components/ExamRunner';
import { loadAttempt } from '@/features/quiz/storage';
import { t } from '@/i18n/fa';
import { EmptyState, Loading, Screen } from '@/ui';

export default function ExamScreen() {
  const { attemptId } = useLocalSearchParams<{ attemptId: string }>();
  const db = useSQLiteContext();
  // Always read the attempt fresh: the runner takes its starting state from it once.
  const attempt = useQuery({
    queryKey: queryKeys.attempt(attemptId),
    queryFn: () => loadAttempt(db, attemptId),
    refetchOnMount: 'always',
  });

  if (!attempt.isFetchedAfterMount) return <Loading />;
  if (!attempt.data) {
    return (
      <Screen bottomInset>
        <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} />
      </Screen>
    );
  }
  if (attempt.data.finishedAt !== null) {
    return <Redirect href={{ pathname: '/exam/[attemptId]/result', params: { attemptId } }} />;
  }
  return <ExamRunner attempt={attempt.data} />;
}
