import { useLocalSearchParams } from 'expo-router';

import { useCatalog } from '@/catalog/store';
import { QuestionEditor } from '@/features/editing/components/QuestionEditor';
import { t } from '@/i18n/fa';
import { EmptyState, Screen } from '@/ui';

/** Editing a flashcard's question, opened from the card: /edit-question?cardId=… */
export default function EditQuestionScreen() {
  const { cardId } = useLocalSearchParams<{ cardId: string }>();
  const card = useCatalog().card(cardId);
  if (!card) {
    return (
      <Screen bottomInset>
        <EmptyState icon="help-circle" title={t.common.notFound} message={t.common.notFoundMessage} tone="neutral" />
      </Screen>
    );
  }
  return <QuestionEditor key={card.id} card={card} />;
}
