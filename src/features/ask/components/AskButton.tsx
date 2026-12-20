import { Pressable, StyleSheet } from 'react-native';

import { t } from '@/i18n/fa';
import { Icon, IconButton, useTheme } from '@/ui';

import { openAsk } from '../focus';

const ICON = 'sparkles';

/** The ask button in a page's header, beside the back button. */
export function HeaderAskButton() {
  const theme = useTheme();
  return (
    <Pressable onPress={() => openAsk()} hitSlop={8} accessibilityRole="button" accessibilityLabel={t.ask.title} style={styles.header}>
      <Icon name={ICON} size={20} tint={theme.colors.onScene} />
    </Pressable>
  );
}

/** The ask button at the top corner of a tab, beside its title. */
export function CornerAskButton() {
  return <IconButton icon={ICON} label={t.ask.title} color="primary" onPress={() => openAsk()} />;
}

const styles = StyleSheet.create({
  header: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
});
