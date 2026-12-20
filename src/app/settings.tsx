/**
 * Settings: a page of its own, opened from the gear beside every tab's title. It starts with
 * the two things people come here for most (sync, and which courses are in the library), then
 * how the app looks, how it schedules study, and the data on this phone.
 */
import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import type { ReactNode } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { useCatalog } from '@/catalog/store';
import { resetProgress } from '@/db/database';
import { queryKeys, useNow } from '@/db/queries';
import { BackdropPicker } from '@/features/backdrop/components/BackdropPicker';
import { RETENTION_OPTIONS } from '@/features/flashcards/scheduler';
import { useSyncStatusText } from '@/features/sync/status';
import { useSyncStore } from '@/features/sync/store';
import { t } from '@/i18n/fa';
import { features } from '@/lib/features';
import { faDigits, faPercent } from '@/lib/format';
import { JALALI_MONTHS, jalaliOfDayKey } from '@/lib/jalali';
import { haptics } from '@/lib/haptics';
import { useSettings, type ExamFeedback, type ThemePreference } from '@/settings/store';
import {
  AppText,
  Button,
  Columns,
  Divider,
  IconTile,
  ListRow,
  Screen,
  SectionHeader,
  SegmentedControl,
  smooth,
  Stepper,
  Surface,
  ToggleRow,
  useLayout,
  useTheme,
  type IconName,
  type SegmentOption,
  type Tone,
} from '@/ui';

const THEME_OPTIONS: SegmentOption<ThemePreference>[] = [
  { value: 'system', label: t.settings.themeOptions.system, icon: 'phone-portrait-outline' },
  { value: 'light', label: t.settings.themeOptions.light, icon: 'sunny-outline' },
  { value: 'dark', label: t.settings.themeOptions.dark, icon: 'moon-outline' },
];

const FEEDBACK_OPTIONS: SegmentOption<ExamFeedback>[] = [
  { value: 'immediate', label: t.builder.feedbackImmediate },
  { value: 'end', label: t.builder.feedbackEnd },
];

const RETENTION_SEGMENTS: SegmentOption<number>[] = RETENTION_OPTIONS.map((value) => ({ value, label: faPercent(value) }));

// A version is not a decimal number: its dots stay dots.
const APP_VERSION = (Constants.expoConfig?.version ?? '—').split('.').map(faDigits).join('.');

export default function SettingsScreen() {
  const catalog = useCatalog();
  const db = useSQLiteContext();
  const queryClient = useQueryClient();
  const theme = useTheme();
  const settings = useSettings();
  const { update } = settings;
  const layout = useLayout();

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

  // On a wide window: the account and how the app looks in one column, how it works in the other.
  const wide = layout.size === 'expanded';
  return (
    <Screen bottomInset width={wide ? 'wide' : 'reading'}>
      <Stack.Screen options={{ title: t.settings.title }} />
      <Columns
        lead={
          <>
            <Account />

            <SectionHeader title={t.settings.appearance} />
            <Surface style={styles.group}>
              <Field icon="contrast" tone="primary" label={t.settings.theme}>
                <SegmentedControl options={THEME_OPTIONS} value={settings.theme} onChange={(value) => update({ theme: value })} />
              </Field>
              <Divider />
              <Field icon="image" tone="success" label={t.settings.backdrop}>
                {/* One row of small pictures where the card is wide, two rows of five otherwise. */}
                <BackdropPicker perRow={layout.size === 'medium' ? 10 : 5} />
              </Field>
              <Divider />
              <Field
                icon="text"
                tone="accent"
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
                {/* A line of lesson text at the chosen size. */}
                <View style={[styles.sample, smooth, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md }]}>
                  <AppText variant="reading" scale={settings.textScale}>
                    {t.settings.textSample}
                  </AppText>
                </View>
              </Field>
            </Surface>
          </>
        }>
        <SectionHeader title={t.settings.study} />
        <Surface style={styles.group}>
          <Field
            icon="albums"
            tone="success"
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
          <ExamDatesRow />
          <Divider />
          <Field icon="pulse" tone="info" label={t.settings.retention} description={t.settings.retentionHint}>
            <SegmentedControl
              options={RETENTION_SEGMENTS}
              value={settings.desiredRetention}
              onChange={(desiredRetention) => update({ desiredRetention })}
            />
          </Field>
          <Divider />
          <View style={styles.fieldRow}>
            <IconTile icon="radio-outline" tone="clay" size={36} />
            <View style={styles.flex}>
              <ToggleRow label={t.settings.haptics} value={settings.haptics} onChange={(value) => update({ haptics: value })} />
            </View>
          </View>
        </Surface>

        {features.exams ? <ExamDefaults /> : null}

        <SectionHeader title={t.settings.data} />
        <Surface style={styles.group}>
          <InfoRow
            icon="leaf"
            tone="primary"
            label={t.settings.contentVersion}
            description={t.settings.contentStats(catalog.totals.courses, catalog.totals.cards, catalog.totals.questions)}
            value={catalog.contentHash}
          />
          <Divider />
          <Button label={t.settings.resetProgress} icon="trash" variant="danger" onPress={confirmReset} fullWidth />
        </Surface>

        <About />
      </Columns>
    </Screen>
  );
}

/** Sync and the course list: each a page of its own, with where it stands on the row. */
function Account() {
  const catalog = useCatalog();
  const now = useNow();
  const connected = useSyncStore((s) => s.code !== null);
  const failed = useSyncStore((s) => s.status === 'error');
  const syncStatus = useSyncStatusText(now);
  return (
    <>
      <SectionHeader title={t.settings.account} />
      <Surface padding={0} style={styles.rows}>
        <View style={styles.rowPad}>
          <ListRow
            title={t.sync.title}
            subtitle={syncStatus}
            leading={
              <IconTile
                icon={connected ? 'cloud-done-outline' : 'cloud-offline-outline'}
                tone={failed ? 'danger' : connected ? 'success' : 'info'}
                size={40}
              />
            }
            onPress={() => router.push('/sync')}
          />
        </View>
        <View style={styles.rowRule}>
          <Divider />
        </View>
        <View style={styles.rowPad}>
          <ListRow
            title={t.courses.title}
            subtitle={t.settings.coursesCount(catalog.totals.courses)}
            leading={<IconTile icon="library-outline" tone="primary" size={40} />}
            onPress={() => router.push('/courses')}
          />
        </View>
      </Surface>
    </>
  );
}

/** The exam dates of the courses, each a short Persian date; opens their page. */
function ExamDatesRow() {
  const catalog = useCatalog();
  const examDates = useSettings((s) => s.examDates);
  const dates = catalog.courses.flatMap((course) => {
    const date = examDates[course.id];
    if (!date) return [];
    const j = jalaliOfDayKey(date);
    return [`${course.title}: ${faDigits(j.jd)} ${JALALI_MONTHS[j.jm - 1]}`];
  });
  return (
    <ListRow
      title={t.examDates.title}
      subtitle={t.examDates.settingsSummary(dates)}
      leading={<IconTile icon="calendar" tone="accent" size={36} />}
      onPress={() => router.push('/exam-dates')}
    />
  );
}

/** The app's mark, quietly at the end of the page. */
function About() {
  return (
    <View style={styles.about}>
      <Image source={require('@/assets/images/icon.png')} style={styles.logo} contentFit="cover" accessibilityIgnoresInvertColors />
      <View>
        <AppText weight="bold" adaptive>
          {t.appName}
        </AppText>
        <AppText variant="caption" color="textMuted" adaptive>
          {`${t.intro.tagline}${t.common.sep}${t.settings.version(APP_VERSION)}`}
        </AppText>
      </View>
    </View>
  );
}

/** Defaults for new exams; shown only while the exams feature is on. */
function ExamDefaults() {
  const settings = useSettings();
  const { update } = settings;
  return (
    <>
      <SectionHeader title={t.settings.examDefaults} />
      <Surface style={styles.group}>
        <Field
          icon="list"
          tone="info"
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
          icon="timer-outline"
          tone="warning"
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
        <Field icon="checkmark-done" tone="success" label={t.builder.feedback}>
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

/** A labelled setting. `inline` sits beside the label; `children` go below it. */
function Field({
  icon,
  tone,
  label,
  description,
  inline,
  children,
}: {
  icon: IconName;
  tone: Tone;
  label: string;
  description?: string;
  inline?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={styles.field}>
      <View style={styles.fieldRow}>
        <IconTile icon={icon} tone={tone} size={36} />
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

function InfoRow({ icon, tone, label, description, value }: { icon: IconName; tone: Tone; label: string; description?: string; value: string }) {
  return (
    <View style={styles.fieldRow}>
      <IconTile icon={icon} tone={tone} size={36} />
      <View style={styles.flex}>
        <AppText weight="medium">{label}</AppText>
        {description ? (
          <AppText variant="caption" color="textMuted">
            {description}
          </AppText>
        ) : null}
      </View>
      <AppText variant="label" color="textMuted" selectable>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  rows: { paddingVertical: 4 },
  rowPad: { paddingHorizontal: 14 },
  rowRule: { marginStart: 66 },
  about: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 12 },
  logo: { width: 44, height: 44, borderRadius: 12, borderCurve: 'continuous', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.28)' },
  group: { gap: 14 },
  field: { gap: 12 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sample: { paddingHorizontal: 14, paddingVertical: 10 },
});
