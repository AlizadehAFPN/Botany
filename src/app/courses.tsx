/**
 * Every course there is to study: those in the library, and the others, to add. A course that
 * is not on the phone yet is downloaded right away when added (a sync, so progress goes too).
 * New courses and new versions come with a sync, so the page opens with where sync stands.
 */
import { useQueryClient } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, StyleSheet, View } from 'react-native';

import { useNow } from '@/db/queries';
import { useCourseChoices, useSetEnrolled, type CourseChoice } from '@/features/content/hooks';
import { CourseEmblem } from '@/features/library/components/CourseCover';
import { runSync } from '@/features/sync/runner';
import { useSyncStatusText } from '@/features/sync/status';
import { useSyncStore } from '@/features/sync/store';
import { t } from '@/i18n/fa';
import { faSize } from '@/lib/format';
import { AppText, Button, Divider, EmptyState, IconTile, Loading, Pill, Screen, SectionHeader, Surface } from '@/ui';

export default function CoursesScreen() {
  const choices = useCourseChoices();
  const connected = useSyncStore((s) => s.code !== null);

  if (!choices.data) return <Loading />;
  const studying = choices.data.filter((c) => c.enrolled);
  // A course no longer offered is listed only while it is studied.
  const others = choices.data.filter((c) => !c.enrolled && !c.archived);

  return (
    <Screen bottomInset width="reading">
      <Stack.Screen options={{ title: t.courses.title }} />
      {connected ? (
        <SyncRow />
      ) : (
        <Surface style={styles.notice}>
          <View style={styles.noticeRow}>
            <IconTile icon="cloud-offline-outline" tone="info" size={38} />
            <AppText variant="label" color="textMuted" style={styles.flex}>
              {t.courses.notConnected}
            </AppText>
          </View>
          <Button label={t.courses.openSync} icon="sync" variant="tonal" onPress={() => router.push('/sync')} fullWidth />
        </Surface>
      )}

      {studying.length > 0 ? (
        <>
          <SectionHeader title={t.courses.studying} />
          <CourseList choices={studying} connected={connected} />
        </>
      ) : null}

      {others.length > 0 ? (
        <>
          <SectionHeader title={t.courses.others} />
          <CourseList choices={others} connected={connected} />
        </>
      ) : connected ? (
        <>
          <SectionHeader title={t.courses.others} />
          <EmptyState glyph="sprout" tone="neutral" title={t.courses.none} message={t.courses.noneMessage} fill />
        </>
      ) : null}
    </Screen>
  );
}

/** Where sync stands, and the button that brings new courses and new versions. */
function SyncRow() {
  const db = useSQLiteContext();
  const queryClient = useQueryClient();
  const now = useNow();
  const status = useSyncStore((s) => s.status);
  const error = useSyncStore((s) => s.error);
  const statusText = useSyncStatusText(now);
  const failed = status === 'error';
  return (
    <Surface style={styles.notice}>
      <View style={styles.noticeRow}>
        <IconTile icon={failed ? 'alert-circle-outline' : 'cloud-done-outline'} tone={failed ? 'danger' : 'success'} size={38} />
        <View style={styles.flex}>
          <AppText variant="label" weight="semibold">
            {statusText}
          </AppText>
          <AppText variant="caption" color={failed && error ? 'danger' : 'textMuted'}>
            {failed && error ? t.sync.errors[error] : t.courses.syncHint}
          </AppText>
        </View>
        <Button label={t.sync.syncNow} icon="sync" size="sm" variant="tonal" loading={status === 'syncing'} onPress={() => void runSync(db, queryClient)} />
      </View>
    </Surface>
  );
}

function CourseList({ choices, connected }: { choices: CourseChoice[]; connected: boolean }) {
  return (
    <Surface padding={0} style={styles.list}>
      {choices.map((choice, i) => (
        <View key={choice.course.id}>
          {i > 0 ? <Divider /> : null}
          <CourseRow choice={choice} connected={connected} />
        </View>
      ))}
    </Surface>
  );
}

function CourseRow({ choice, connected }: { choice: CourseChoice; connected: boolean }) {
  const db = useSQLiteContext();
  const queryClient = useQueryClient();
  const syncing = useSyncStore((s) => s.status === 'syncing');
  const setEnrolled = useSetEnrolled();
  const { course, enrolled, onPhone, updateWaiting, archived } = choice;

  const download = () => void runSync(db, queryClient);

  const add = () => {
    setEnrolled.mutate(
      { courseId: course.id, enrolled: true },
      // Not on the phone yet: get it now, which is what the button said it would do.
      { onSuccess: () => (onPhone ? undefined : download()) },
    );
  };

  const remove = () => {
    Alert.alert(t.courses.removeTitle(course.title), archived ? t.courses.removeArchivedMessage : t.courses.removeMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.courses.removeConfirm,
        style: 'destructive',
        onPress: () => setEnrolled.mutate({ courseId: course.id, enrolled: false }),
      },
    ]);
  };

  const meta = [
    t.common.chapters(course.chapters),
    course.cards > 0 ? t.common.cards(course.cards) : null,
    course.questions > 0 ? t.common.questions(course.questions) : null,
  ].filter(Boolean);

  const status = !enrolled
    ? null
    : archived
      ? { label: t.courses.archived, tone: 'neutral' as const, hint: null }
      : !onPhone
        ? { label: t.courses.waiting, tone: 'warning' as const, hint: t.courses.waitingHint }
        : updateWaiting
          ? { label: t.courses.updateWaiting, tone: 'info' as const, hint: t.courses.updateHint }
          : { label: t.courses.inLibrary, tone: 'success' as const, hint: null };

  return (
    <View style={styles.row}>
      <View style={styles.head}>
        <CourseEmblem course={course} size={52} />
        <View style={styles.flex}>
          <AppText weight="bold" numberOfLines={2} bidi>
            {course.title}
          </AppText>
          {course.subtitle ? (
            <AppText variant="caption" color="textMuted" numberOfLines={2} bidi>
              {course.subtitle}
            </AppText>
          ) : null}
          <AppText variant="caption" color="textMuted">
            {meta.join(t.common.sep)}
          </AppText>
        </View>
      </View>

      {enrolled ? (
        <>
          <View style={styles.footer}>
            {status ? <Pill label={status.label} tone={status.tone} size="sm" /> : null}
            <View style={styles.flex} />
            <Button label={t.courses.remove} variant="ghost" size="sm" onPress={remove} disabled={setEnrolled.isPending} />
          </View>
          {status?.hint ? (
            <AppText variant="caption" color="textMuted">
              {status.hint}
            </AppText>
          ) : null}
          {!onPhone && !archived ? (
            <Button
              label={t.courses.download}
              icon="cloud-download-outline"
              size="sm"
              onPress={download}
              loading={syncing}
              disabled={!connected}
            />
          ) : null}
        </>
      ) : (
        <>
          <Button
            label={onPhone ? t.courses.add : t.courses.addAndDownload(faSize(course.bytes))}
            icon={onPhone ? 'add' : 'cloud-download-outline'}
            size="sm"
            variant="tonal"
            onPress={add}
            loading={setEnrolled.isPending || (syncing && !onPhone)}
            disabled={!onPhone && !connected}
          />
          {!onPhone && !connected ? (
            <AppText variant="caption" color="textMuted">
              {t.courses.needsConnection}
            </AppText>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  notice: { gap: 12 },
  noticeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  list: { overflow: 'hidden' },
  row: { padding: 14, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 },
});
