import { Stack } from 'expo-router';

import { SyncPanel } from '@/features/sync/SyncPanel';
import { t } from '@/i18n/fa';
import { Screen } from '@/ui';

/** Sync between phones: reached from the round button beside every tab's title, and from settings. */
export default function SyncScreen() {
  return (
    <Screen bottomInset width="reading">
      <Stack.Screen options={{ title: t.sync.title }} />
      <SyncPanel />
    </Screen>
  );
}
