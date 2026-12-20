import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { SyncButton } from '@/features/sync/SyncButton';
import { t } from '@/i18n/fa';
import { IconButton } from '@/ui';

/**
 * What sits beside the title of every tab, always in the same place: sync, and the way into
 * settings (which is a page of its own, not a tab).
 */
export function TabActions() {
  return (
    <View style={styles.row}>
      <SyncButton />
      <IconButton icon="settings-outline" label={t.settings.title} onPress={() => router.push('/settings')} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Lifted a little, so the buttons sit on the title's line rather than under it.
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
});
