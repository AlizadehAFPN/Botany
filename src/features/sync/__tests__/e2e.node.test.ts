/**
 * Two phones syncing through a real sync server, and a phone downloading a course and its
 * images. Skipped unless SYNC_E2E_URL is set,
 * e.g. against `wrangler dev` (see server/sync/README.md):
 *
 *   SYNC_E2E_URL=http://127.0.0.1:8787 npx jest src/features/sync/__tests__/e2e.node.test.ts
 *
 * Sync codes are made with the admin token, read from SYNC_E2E_TOKEN_FILE
 * (default server/sync/.dev.vars, the local server's). The server must have the bundled
 * courses published (scripts/content/import.ts --publish).
 */
import { createHash } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';

import { afterEach, beforeAll, describe, expect, it } from '@jest/globals';

import type { SnapshotImage } from '@/catalog/snapshot';
import { seedSnapshot } from '@/features/content/seed';
import { loadEnrollments, loadInstalled } from '@/features/content/storage';
import { syncCourses, type ImageStore } from '@/features/content/sync';
import { createAttempt, finishAttempt, listAttempts, loadAttempt, saveAnswer } from '@/features/quiz/storage';
import type { QuizItem } from '@/features/quiz/types';
import { loadCardStates, recordReview } from '@/features/flashcards/storage';
import { loadChapterProgress, markChapterOpened, setChapterCompleted } from '@/features/reader/storage';
import { openMigratedDatabase, type TestDatabase } from '@/test/sqlite.node';

import { readTokenFile } from '../../../../scripts/content/server';
import { checkSyncCode, SyncError, syncApi } from '../api';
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

/** Raw bytes of a GET, for images. */
function nodeGetBytes(url: string, headers: Record<string, string>) {
  const client = url.startsWith('https:') ? https : http;
  return new Promise<{ status: number; body: Buffer }>((resolve, reject) => {
    client
      .get(url, { headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks) }));
      })
      .on('error', reject);
  });
}

/** Image files in memory, downloaded and checked like the app's (images.ts). Nothing counts as bundled. */
class DownloadedImages implements ImageStore {
  files = new Map<string, Buffer>();
  has = (image: SnapshotImage) => this.files.has(image.sha256);
  download = async (image: SnapshotImage, { url, headers }: { url: string; headers: Record<string, string> }) => {
    const { status, body } = await nodeGetBytes(url, headers);
    if (status !== 200) throw new Error(`image ${image.sha256.slice(0, 12)}: status ${status}`);
    if (body.length !== image.bytes || createHash('sha256').update(body).digest('hex') !== image.sha256) {
      throw new Error(`image ${image.sha256.slice(0, 12)} arrived damaged`);
    }
    this.files.set(image.sha256, body);
  };
  prune = (keep: ReadonlySet<string>) => {
    for (const sha of this.files.keys()) if (!keep.has(sha)) this.files.delete(sha);
  };
}

/** A new account, made the only way there is: from the admin panel's API. */
async function newSyncCode(base: string, courses?: string[]): Promise<string> {
  const token = readTokenFile(process.env.SYNC_E2E_TOKEN_FILE ?? path.join(__dirname, '../../../../server/sync/.dev.vars'));
  const response = await nodeFetch(`${base}/admin/v1/accounts`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ label: 'sync e2e test', courses }),
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { code: string }).code;
}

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
    const code = await newSyncCode(base);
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

  it('carries a finished exam to the other phone', async () => {
    const api = syncApi(await newSyncCode(base), base);
    const a = await phone();
    const b = await phone();
    const items: QuizItem[] = [
      { sourceId: 'q-1', origin: 'bank', chapterId: 'ch1', prompt: [], explanation: [], kind: 'truefalse', answer: false },
    ];
    const config = { chapterIds: ['ch1'], count: 1, sources: { bank: true, cards: false }, timeLimit: 0, feedback: 'end' as const, seed: 1 };
    await createAttempt(a, { id: 'e-e2e', title: 'آزمون', config, items, startedAt: 1_000 });
    await saveAnswer(a, 'e-e2e', 0, items[0], { kind: 'truefalse', value: false }, 1_100);
    await finishAttempt(a, 'e-e2e', 1_200);

    await syncProgress(a, api);
    await syncProgress(b, api);
    expect(await loadAttempt(b, 'e-e2e')).toEqual(await loadAttempt(a, 'e-e2e'));
    expect((await listAttempts(b))[0]).toMatchObject({ score: 1, correctCount: 1, total: 1 });
  }, 60_000);

  it('downloads a course and its images, and follows the account\'s courses', async () => {
    const PLANT = 'plant-anatomy-physiology';
    const code = await newSyncCode(base, [PLANT]);
    const db = await phone();
    // As if the phone had an older version: the server's has to be downloaded, images and all.
    await db.runAsync(
      "INSERT INTO course_content (course_id, version, content_hash, snapshot, installed_at) VALUES (?, 0, 'old', '{}', 0)",
      PLANT,
    );
    const images = new DownloadedImages();

    const result = await syncCourses(db, syncApi(code, base), images);

    expect(result).toEqual({ installed: 1, removed: 0, repaired: 0 });
    const [installed] = await loadInstalled(db);
    const seed = seedSnapshot(PLANT)!;
    expect(installed.contentHash).toBe(seed.contentHash);
    expect({ ...installed, publishedAt: 0 }).toEqual(seed); // the server's version 1 is the bundled course
    expect(images.files.size).toBe(new Set(Object.values(seed.images).map((i) => i.sha256)).size);
    // The account studies only this course: chemistry leaves the library.
    const enrollments = await loadEnrollments(db);
    expect(enrollments.filter((e) => e.enrolled).map((e) => e.courseId)).toEqual([PLANT]);
    expect(enrollments.every((e) => !e.pending)).toBe(true);
  }, 120_000);
});
