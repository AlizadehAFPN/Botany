import { NativeTabs } from 'expo-router/native-tabs';

import { CornerAskButton } from '@/features/ask/components/AskButton';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { ScreenCorner, useTheme } from '@/ui';

/**
 * What to do today, what there is to read, exams, and how it is going. Settings is a page, opened from the gear beside each
 * title; questions about the notes from the button in the corner at the title's other end.
 */
export default function TabsLayout() {
  const theme = useTheme();
  return (
    <ScreenCorner.Provider value={<CornerAskButton />}>
      <NativeTabs
        tintColor={theme.colors.primary}
        labelStyle={{ fontFamily: theme.fonts.medium }}>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>{t.tabs.today}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'sun.max', selected: 'sun.max.fill' }} md="today" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="library">
          <NativeTabs.Trigger.Label>{t.tabs.library}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'books.vertical', selected: 'books.vertical.fill' }} md="library_books" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="exams" hidden={!features.exams}>
          <NativeTabs.Trigger.Label>{t.tabs.exams}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'checklist', selected: 'checklist.checked' }} md="quiz" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="progress">
          <NativeTabs.Trigger.Label>{t.tabs.progress}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: 'chart.bar', selected: 'chart.bar.fill' }} md="bar_chart" />
        </NativeTabs.Trigger>
      </NativeTabs>
    </ScreenCorner.Provider>
  );
}
