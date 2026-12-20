/** The sync page: connecting this phone with an invite code, syncing, and the code for another phone. */
import { useQueryClient } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, Share, StyleSheet, TextInput, View } from 'react-native';

import { useNow } from '@/db/queries';
import { withWriteLock } from '@/db/writeLock';
import { claimLocalCourses } from '@/features/content/storage';
import { t } from '@/i18n/fa';
import { haptics } from '@/lib/haptics';
import { AppText, Button, IconTile, SectionHeader, Surface, useTheme } from '@/ui';

import { checkSyncCode, SyncError, type SyncErrorKind } from './api';
import { formatSyncCode, normalizeSyncCode } from './code';
import { runSync } from './runner';
import { useSyncStatusText } from './status';
import { resetSyncMarkers } from './storage';
import { useSyncStore } from './store';

type FormError = SyncErrorKind | 'badFormat';

export function SyncPanel() {
  const code = useSyncStore((s) => s.code);
  return code ? <Connected code={code} /> : <NotConnected />;
}

function NotConnected() {
  const db = useSQLiteContext();
  const queryClient = useQueryClient();
  const theme = useTheme();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormError | null>(null);

  const connect = async () => {
    const code = normalizeSyncCode(input);
    if (!code) {
      setError('badFormat');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await checkSyncCode(code);
      // A fresh start against this code: send everything on this phone, download everything on the server.
      // The courses studied here are added to the account's, unless this phone has nothing in them yet.
      await withWriteLock(() =>
        db.withTransactionAsync(async () => {
          await resetSyncMarkers(db);
          await claimLocalCourses(db);
        }),
      );
      useSyncStore.getState().connect(code);
      haptics.success();
      void runSync(db, queryClient);
    } catch (e) {
      setError(e instanceof SyncError ? e.kind : 'server');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Surface style={styles.group}>
      <View style={styles.head}>
        <IconTile icon="cloud-offline-outline" tone="info" size={44} />
        <View style={styles.flex}>
          <AppText variant="title" weight="bold">
            {t.sync.notConnected}
          </AppText>
          <AppText variant="label" color="textMuted">
            {t.sync.intro}
          </AppText>
        </View>
      </View>
      <AppText weight="medium">{t.sync.enterLabel}</AppText>
      <TextInput
        value={input}
        onChangeText={(text) => {
          setInput(text);
          setError(null);
        }}
        placeholder={t.sync.enterPlaceholder}
        placeholderTextColor={theme.colors.textFaint}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        returnKeyType="done"
        onSubmitEditing={() => void connect()}
        style={[
          styles.input,
          {
            color: theme.colors.text,
            borderColor: error ? theme.colors.danger : theme.colors.border,
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.surfaceMuted,
          },
        ]}
      />
      {error ? (
        <AppText variant="caption" color="danger">
          {t.sync.errors[error]}
        </AppText>
      ) : null}
      <Button
        label={t.sync.connect}
        icon="sync"
        size="lg"
        onPress={() => void connect()}
        loading={busy}
        disabled={busy || input.trim() === ''}
        fullWidth
      />
    </Surface>
  );
}

function Connected({ code }: { code: string }) {
  const db = useSQLiteContext();
  const queryClient = useQueryClient();
  const theme = useTheme();
  const now = useNow();
  const status = useSyncStore((s) => s.status);
  const error = useSyncStore((s) => s.error);
  const statusText = useSyncStatusText(now);
  const formatted = formatSyncCode(code);
  const failed = status === 'error';

  const confirmDisconnect = () => {
    Alert.alert(t.sync.disconnectTitle, t.sync.disconnectMessage, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.sync.disconnectConfirm, style: 'destructive', onPress: () => useSyncStore.getState().disconnect() },
    ]);
  };

  return (
    <>
      {/* What the page is for comes first: where sync stands, and the button that runs it. */}
      <Surface style={styles.group}>
        <View style={styles.head}>
          <IconTile icon={failed ? 'alert-circle-outline' : 'cloud-done-outline'} tone={failed ? 'danger' : 'success'} size={44} />
          <View style={styles.flex}>
            <AppText variant="title" weight="bold">
              {t.sync.connected}
            </AppText>
            <AppText variant="label" color="textMuted">
              {statusText}
            </AppText>
          </View>
        </View>
        {failed && error ? (
          <AppText variant="label" color="danger">
            {t.sync.errors[error]}
          </AppText>
        ) : null}
        <Button
          label={t.sync.syncNow}
          icon="sync"
          size="lg"
          onPress={() => void runSync(db, queryClient)}
          loading={status === 'syncing'}
          fullWidth
        />
        <AppText variant="caption" color="textMuted">
          {t.sync.manualHint}
        </AppText>
      </Surface>

      <SectionHeader title={t.sync.codeLabel} />
      <Surface style={styles.group}>
        <View
          style={[
            styles.codeBox,
            { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.colors.borderStrong, borderRadius: theme.radius.md },
          ]}>
          <AppText selectable weight="bold" style={styles.code}>
            {formatted}
          </AppText>
        </View>
        <AppText variant="caption" color="textMuted">
          {t.sync.codeHint}
        </AppText>
        <Button label={t.sync.share} icon="share-outline" variant="tonal" onPress={() => void Share.share({ message: formatted })} fullWidth />
      </Surface>

      <Button label={t.sync.disconnect} variant="ghost" onPress={confirmDisconnect} fullWidth />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: {
    borderWidth: 1,
    borderCurve: 'continuous',
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    // The code is Latin letters and digits: always left to right.
    textAlign: 'left',
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
  },
  codeBox: { paddingVertical: 14, paddingHorizontal: 12, alignItems: 'center', borderWidth: 1, borderStyle: 'dashed' },
  code: { writingDirection: 'ltr', textAlign: 'center', letterSpacing: 1, fontVariant: ['tabular-nums'] },
});
