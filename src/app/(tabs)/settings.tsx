import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useSQLiteContext } from 'expo-sqlite';
import type { ReactNode } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { catalog } from '@/catalog/catalog';
import { resetProgress } from '@/db/database';
import { queryKeys } from '@/db/queries';
import { useSyncStore } from '@/features/sync/store';
import { SyncSettings } from '@/features/sync/SyncSettings';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { faDigits, faPercent } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useSettings, type ExamFeedback, type ThemePreference } from '@/settings/store';
import {
  AppText,
  Button,
  Divider,
  Screen,
  SectionHeader,
  SegmentedControl,
  Stepper,
  Surface,
  ToggleRow,
  type SegmentOption,
} from '@/ui';

const THEME_OPTIONS: SegmentOption<ThemePreference>[] = [
  { value: 'system', label: t.settings.themeOptions.system },
  { value: 'light', label: t.settings.themeOptions.light },
  { value: 'dark', label: t.settings.themeOptions.dark },
];

const FEEDBACK_OPTIONS: SegmentOption<ExamFeedback>[] = [
  { value: 'immediate', label: t.builder.feedbackImmediate },
  { value: 'end', label: t.builder.feedbackEnd },
];

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const queryClient = useQueryClient();
  const settings = useSettings();
  const { update } = settings;

  const syncConnected = useSyncStore((s) => s.code !== null);

  const confirmReset = () => {
    const message = syncConnected ? t.settings.resetConfirmMessageSynced : t.settings.resetConfirmMessage;
    Alert.alert(t.settings.resetConfirmTitle, message, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: async () => {
          // Otherwise the next sync would bring everything back from the server.
          useSyncStore.getState().disconnect();
          await resetProgress(db);
          await queryClient.invalidateQueries({ queryKey: queryKeys.progress });
          haptics.success();
          Alert.alert(t.settings.resetDone);
        },
      },
    ]);
  };

  return (
    <Screen tab title={t.settings.title}>
      <SectionHeader title={t.settings.appearance} />
      <Surface style={styles.group}>
        <Field label={t.settings.theme}>
          <SegmentedControl options={THEME_OPTIONS} value={settings.theme} onChange={(theme) => update({ theme })} />
        </Field>
        <Divider />
        <Field
          label={t.settings.textSize}
          inline={
            <Stepper
              value={settings.textScale}
              min={0.8}
              max={1.6}
              step={0.1}
              format={faPercent}
              onChange={(textScale) => update({ textScale })}
            />
          }>
          <AppText variant="reading" scale={settings.textScale} color="textMuted">
            {t.settings.textSample}
          </AppText>
        </Field>
      </Surface>

      <SectionHeader title={t.settings.study} />
      <Surface style={styles.group}>
        <Field
          label={t.settings.newPerDay}
          description={t.settings.newPerDayHint}
          inline={
            <Stepper
              value={settings.newCardsPerDay}
              min={0}
              max={200}
              step={5}
              onChange={(newCardsPerDay) => update({ newCardsPerDay })}
            />
          }
        />
        <Divider />
        <ToggleRow label={t.settings.haptics} value={settings.haptics} onChange={(value) => update({ haptics: value })} />
      </Surface>

      {features.exams ? <ExamDefaults /> : null}

      <SyncSettings />

      <SectionHeader title={t.settings.data} />
      <Surface style={styles.group}>
        <InfoRow label={t.settings.contentVersion} value={catalog.contentHash} />
        <AppText variant="caption" color="textMuted">
          {t.settings.contentStats(catalog.totals.courses, catalog.totals.cards, catalog.totals.questions)}
        </AppText>
        <Divider />
        <InfoRow label={t.settings.appVersion} value={faDigits(Constants.expoConfig?.version ?? '—')} />
        <Divider />
        <Button label={t.settings.resetProgress} icon="trash" variant="danger" onPress={confirmReset} fullWidth />
      </Surface>
    </Screen>
  );
}

/** A labelled setting. `inline` sits beside the label; `children` go below it. */
/** Defaults for new exams; shown only while the exams feature is on. */
function ExamDefaults() {
  const settings = useSettings();
  const { update } = settings;
  return (
    <>
      <SectionHeader title={t.settings.examDefaults} />
      <Surface style={styles.group}>
        <Field
          label={t.builder.count}
          inline={
            <Stepper
              value={settings.examQuestionCount}
              min={5}
              max={100}
              step={5}
              onChange={(examQuestionCount) => update({ examQuestionCount })}
            />
          }
        />
        <Divider />
        <Field
          label={t.builder.timeLimit}
          inline={
            <Stepper
              value={settings.examTimeLimit}
              min={0}
              max={180}
              step={5}
              format={(v) => (v === 0 ? '∞' : faDigits(v))}
              onChange={(examTimeLimit) => update({ examTimeLimit })}
            />
          }
          description={settings.examTimeLimit === 0 ? t.builder.noLimit : t.common.minutes(settings.examTimeLimit)}
        />
        <Divider />
        <Field label={t.builder.feedback}>
          <SegmentedControl
            options={FEEDBACK_OPTIONS}
            value={settings.examFeedback}
            onChange={(examFeedback) => update({ examFeedback })}
          />
        </Field>
      </Surface>
    </>
  );
}

function Field({
  label,
  description,
  inline,
  children,
}: {
  label: string;
  description?: string;
  inline?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={styles.field}>
      <View style={styles.fieldRow}>
        <View style={styles.flex}>
          <AppText weight="medium">{label}</AppText>
          {description ? (
            <AppText variant="caption" color="textMuted">
              {description}
            </AppText>
          ) : null}
        </View>
        {inline}
      </View>
      {children}
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fieldRow}>
      <AppText weight="medium" style={styles.flex}>
        {label}
      </AppText>
      <AppText color="textMuted" selectable>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: 14 },
  field: { gap: 10 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
