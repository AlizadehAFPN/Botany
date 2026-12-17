/**
 * Two phones syncing through a real sync server. Skipped unless SYNC_E2E_URL is set,
 * e.g. against `wrangler dev` (see server/sync/README.md):
 *
 *   SYNC_E2E_URL=http://127.0.0.1:8787 npx jest src/features/sync/__tests__/e2e.node.test.ts
 */
import http from 'node:http';
import https from 'node:https';

import { afterEach, beforeAll, describe, expect, it } from '@jest/globals';

import { loadCardStates, recordReview } from '@/features/flashcards/storage';
import { loadChapterProgress, markChapterOpened, setChapterCompleted } from '@/features/reader/storage';
import { openMigratedDatabase, type TestDatabase } from '@/test/sqlite.node';

import { checkSyncCode, createSyncCode, SyncError, syncApi } from '../api';
import { syncProgress } from '../engine';
import { collectLocalChanges } from '../storage';

const URL = process.env.SYNC_E2E_URL;
const open: TestDatabase[] = [];

/**
 * jest-expo installs Expo's native fetch, which has no network under Jest.
 * The sync client only needs method, headers, a JSON body, status and json().
 */
function nodeFetch(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  const client = url.startsWith('https:') ? https : http;
  return new Promise<{ status: number; ok: boolean; json: () => Promise<unknown> }>((resolve, reject) => {
    const req = client.request(url, { method: init.method ?? 'GET', headers: init.headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        const status = res.statusCode ?? 0;
        resolve({ status, ok: status >= 200 && status < 300, json: async () => JSON.parse(text) });
      });
    });
    req.on('error', reject);
    if (init.body !== undefined) req.write(init.body);
    req.end();
  });
}

beforeAll(() => {
  Object.defineProperty(globalThis, 'fetch', { value: nodeFetch, configurable: true, writable: true });
});
afterEach(() => {
  for (const t of open.splice(0)) t.close();
});

async function phone() {
  const t = await openMigratedDatabase();
  open.push(t);
  return t.db;
}

(URL ? describe : describe.skip)('sync end to end', () => {
  const base = URL ?? '';

  it('rejects an unknown code', async () => {
    await expect(checkSyncCode('0123456789ABCDEFGHJKMNPQ', base)).rejects.toMatchObject({ kind: 'invalid_code' });
    await expect(checkSyncCode('0123456789ABCDEFGHJKMNPQ', base)).rejects.toBeInstanceOf(SyncError);
  }, 30_000);

  it('brings two phones to the same progress', async () => {
    const code = await createSyncCode(base);
    await checkSyncCode(code, base);
    const api = syncApi(code, base);
    const a = await phone();
    const b = await phone();

    // A long history on phone A, a little on phone B, one card reviewed on both.
    for (let i = 0; i < 900; i++) {
      await recordReview(a, {
        cardId: `card${i % 250}`,
        schedule: { due: 10_000 + i, reps: 1, lapses: 0, lastReview: 1_000 + i, scheduler: 'fsrs', data: { i } },
        rating: 3,
        wasNew: i < 250,
        reviewedAt: 1_000 + i,
        durationMs: 800,
      });
    }
    await recordReview(b, {
      cardId: 'card0',
      schedule: { due: 99_999, reps: 9, lapses: 1, lastReview: 50_000, scheduler: 'fsrs', data: { fromB: true } },
      rating: 4,
      wasNew: false,
      reviewedAt: 50_000,
      durationMs: 500,
    });
    await markChapterOpened(a, 'ch1', 2_000);
    await setChapterCompleted(b, 'ch1', 3_000, 3_000);

    await syncProgress(a, api);
    await syncProgress(b, api);
    await syncProgress(a, api);

    const statesA = await loadCardStates(a);
    const statesB = await loadCardStates(b);
    expect(statesA.size).toBe(250);
    expect(statesB.size).toBe(250);
    expect(statesA.get('card0')).toMatchObject({ lastReview: 50_000, reps: 9, data: { fromB: true } });
    expect(statesB.get('card0')).toEqual(statesA.get('card0'));
    expect(statesB.get('card249')).toEqual(statesA.get('card249'));

    const count = async (db: typeof a) =>
      (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM review_log'))?.n;
    expect(await count(a)).toBe(901);
    expect(await count(b)).toBe(901);

    for (const db of [a, b]) {
      expect((await loadChapterProgress(db)).get('ch1')).toEqual({ chapterId: 'ch1', openedAt: 2_000, completedAt: 3_000 });
      const pending = await collectLocalChanges(db, 1000);
      expect(pending.cards.length + pending.logs.length + pending.chapters.length).toBe(0);
    }
  }, 60_000);
});
