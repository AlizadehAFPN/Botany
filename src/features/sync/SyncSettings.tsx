/** The "sync between phones" section of the settings screen. */
import { useQueryClient } from '@tanstack/react-query';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, Share, StyleSheet, TextInput, View } from 'react-native';

import { useNow } from '@/db/queries';
import { withWriteLock } from '@/db/writeLock';
import { t } from '@/i18n/fa';
import { faInterval } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { AppText, Button, Divider, IconTile, SectionHeader, Surface, useTheme } from '@/ui';

import { checkSyncCode, createSyncCode, SyncError, type SyncErrorKind } from './api';
import { formatSyncCode, normalizeSyncCode } from './code';
import { runSync } from './runner';
import { resetSyncMarkers } from './storage';
import { useSyncStore } from './store';

type FormError = SyncErrorKind | 'badFormat';

export function SyncSettings() {
  const code = useSyncStore((s) => s.code);
  return (
    <>
      <SectionHeader title={t.sync.title} />
      <Surface style={styles.group}>{code ? <Connected code={code} /> : <NotConnected />}</Surface>
    </>
  );
}

function NotConnected() {
  const db = useSQLiteContext();
  const queryClient = useQueryClient();
  const theme = useTheme();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<'create' | 'connect' | null>(null);
  const [error, setError] = useState<FormError | null>(null);

  const connectWith = async (code: string) => {
    // A fresh start against this code: send everything on this phone, download everything on the server.
    await withWriteLock(() => db.withTransactionAsync(() => resetSyncMarkers(db)));
    useSyncStore.getState().connect(code);
    haptics.success();
    void runSync(db, queryClient);
  };

  const run = async (kind: 'create' | 'connect', task: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(e instanceof SyncError ? e.kind : 'server');
    } finally {
      setBusy(null);
    }
  };

  const create = () => run('create', async () => connectWith(await createSyncCode()));

  const connect = () => {
    const code = normalizeSyncCode(input);
    if (!code) {
      setError('badFormat');
      return;
    }
    void run('connect', async () => {
      await checkSyncCode(code);
      await connectWith(code);
    });
  };

  return (
    <>
      <View style={styles.intro}>
        <IconTile icon="phone-portrait-outline" tone="info" size={38} />
        <AppText variant="label" color="textMuted" style={styles.flex}>
          {t.sync.intro}
        </AppText>
      </View>
      <Button label={t.sync.create} icon="sync" onPress={() => void create()} loading={busy === 'create'} disabled={busy !== null} fullWidth />
      <Divider />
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
        onSubmitEditing={connect}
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
      <Button
        label={t.sync.connect}
        variant="tonal"
        onPress={connect}
        loading={busy === 'connect'}
        disabled={busy !== null || input.trim() === ''}
        fullWidth
      />
      {error ? (
        <AppText variant="caption" color="danger">
          {t.sync.errors[error]}
        </AppText>
      ) : null}
    </>
  );
}

function Connected({ code }: { code: string }) {
  const db = useSQLiteContext();
  const queryClient = useQueryClient();
  const theme = useTheme();
  const now = useNow();
  const { status, error, lastSyncedAt } = useSyncStore();
  const formatted = formatSyncCode(code);

  const statusText =
    status === 'syncing'
      ? t.sync.syncing
      : lastSyncedAt == null
        ? t.sync.neverSynced
        : t.sync.lastSynced(now - lastSyncedAt < 60_000 ? t.sync.justNow : `${faInterval(now - lastSyncedAt)} پیش`);

  const confirmDisconnect = () => {
    Alert.alert(t.sync.disconnectTitle, t.sync.disconnectMessage, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.sync.disconnectConfirm, style: 'destructive', onPress: () => useSyncStore.getState().disconnect() },
    ]);
  };

  return (
    <>
      <AppText weight="medium">{t.sync.codeLabel}</AppText>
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
      <Divider />
      <View style={styles.status}>
        <View style={[styles.statusDot, { backgroundColor: status === 'error' ? theme.colors.danger : theme.colors.success }]} />
        <AppText variant="label" color="textMuted" style={styles.flex}>
          {statusText}
        </AppText>
      </View>
      {status === 'error' && error ? (
        <AppText variant="caption" color="danger">
          {t.sync.errors[error]}
        </AppText>
      ) : null}
      <Button
        label={t.sync.syncNow}
        icon="sync"
        variant="outline"
        onPress={() => void runSync(db, queryClient)}
        loading={status === 'syncing'}
        fullWidth
      />
      <Button label={t.sync.disconnect} variant="ghost" onPress={confirmDisconnect} fullWidth />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: 12 },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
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
