import { afterEach, describe, expect, it } from '@jest/globals';

import { migrateDatabase, migrations } from '@/db/migrations';
import { loadCardStates, recordReview } from '@/features/flashcards/storage';
import { loadChapterProgress, markChapterOpened, setChapterCompleted } from '@/features/reader/storage';
import { openMigratedDatabase, openTestDatabase, type TestDatabase } from '@/test/sqlite.node';

import { syncProgress } from '../engine';
import { collectLocalChanges, getPullCursor, resetSyncMarkers } from '../storage';
import type { Changes, PullPage, SyncApi, SyncCard, SyncChapter, SyncLog } from '../types';

/**
 * The server's merge rules in memory (server/sync/src/index.ts implements them in SQL;
 * server/sync/README.md describes the end-to-end test against the real Worker).
 */
class FakeServer {
  seq = 0;
  cards = new Map<string, SyncCard & { seq: number }>();
  logs = new Map<string, SyncLog & { seq: number }>();
  chapters = new Map<string, SyncChapter & { seq: number }>();
  pushes = 0;

  api(): SyncApi {
    return { push: async (c) => this.push(c), pull: async (after) => this.pull(after) };
  }

  private push(changes: Changes): Omit<Changes, 'logs'> {
    this.pushes++;
    const seq = ++this.seq;
    for (const c of changes.cards) {
      const old = this.cards.get(c.card_id);
      if (!old || c.last_review > old.last_review) this.cards.set(c.card_id, { ...c, seq });
    }
    for (const l of changes.logs) if (!this.logs.has(l.uid)) this.logs.set(l.uid, { ...l, seq });
    const later = (a: number | null, b: number | null) => (a ?? -1) > (b ?? -1);
    for (const ch of changes.chapters) {
      const old = this.chapters.get(ch.chapter_id);
      if (!old) {
        this.chapters.set(ch.chapter_id, { ...ch, seq });
        continue;
      }
      const opened = later(ch.opened_at, old.opened_at);
      const completed = later(ch.completed_updated_at, old.completed_updated_at);
      if (!opened && !completed) continue;
      this.chapters.set(ch.chapter_id, {
        chapter_id: ch.chapter_id,
        opened_at: opened ? ch.opened_at : old.opened_at,
        completed_at: completed ? ch.completed_at : old.completed_at,
        completed_updated_at: completed ? ch.completed_updated_at : old.completed_updated_at,
        seq,
      });
    }
    return {
      cards: changes.cards.map((c) => strip(this.cards.get(c.card_id)!)),
      chapters: changes.chapters.map((c) => strip(this.chapters.get(c.chapter_id)!)),
    };
  }

  private pull(after: number): PullPage {
    const newer = <T extends { seq: number }>(rows: Map<string, T>) =>
      [...rows.values()].filter((r) => r.seq > after).map(strip);
    return {
      cards: newer(this.cards),
      logs: newer(this.logs),
      chapters: newer(this.chapters),
      cursor: this.seq,
      more: false,
    };
  }
}

function strip<T extends { seq: number }>(row: T): Omit<T, 'seq'> {
  const { seq: _seq, ...rest } = row;
  return rest;
}

const open: TestDatabase[] = [];
afterEach(() => {
  for (const t of open.splice(0)) t.close();
});

async function phone() {
  const t = await openMigratedDatabase();
  open.push(t);
  return t.db;
}

type Db = Awaited<ReturnType<typeof phone>>;

function review(db: Db, cardId: string, at: number, rating: 1 | 2 | 3 | 4 = 3, wasNew = false) {
  return recordReview(db, {
    cardId,
    schedule: { due: at + 86_400_000, reps: 1, lapses: 0, lastReview: at, scheduler: 'fsrs', data: { at } },
    rating,
    wasNew,
    reviewedAt: at,
    durationMs: 1000,
  });
}

async function logUids(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ uid: string }>('SELECT uid FROM review_log ORDER BY uid');
  return rows.map((r) => r.uid);
}

async function nothingToSend(db: Db): Promise<boolean> {
  const c = await collectLocalChanges(db, 1000);
  return c.cards.length + c.logs.length + c.chapters.length === 0;
}

describe('migration 3: sync between phones', () => {
  it('gives existing reviews unique ids and keeps everything else', async () => {
    const t = openTestDatabase();
    open.push(t);
    const { db } = t;
    for (const m of migrations.filter((m) => m.version <= 2)) await m.up(db);
    await db.execAsync('PRAGMA user_version = 2');
    for (let i = 0; i < 50; i++) {
      await db.runAsync(
        'INSERT INTO review_log (card_id, rating, was_new, reviewed_at, duration_ms) VALUES (?, 3, 0, ?, NULL)',
        `c${i}`,
        i,
      );
    }
    await db.runAsync("INSERT INTO chapter_progress (chapter_id, opened_at, completed_at) VALUES ('ch', 5, 7)");

    await migrateDatabase(db);

    const logs = await db.getAllAsync<{ id: number; uid: string; synced: number; card_id: string }>(
      'SELECT id, uid, synced, card_id FROM review_log ORDER BY id',
    );
    expect(logs).toHaveLength(50);
    expect(new Set(logs.map((l) => l.uid)).size).toBe(50);
    expect(logs.every((l) => /^[0-9a-f]{32}$/.test(l.uid) && l.synced === 0)).toBe(true);
    expect(logs[49]).toMatchObject({ id: 50, card_id: 'c49' });
    expect(await db.getFirstAsync('SELECT completed_updated_at FROM chapter_progress')).toEqual({ completed_updated_at: 7 });
  });
});

describe('sync between two phones', () => {
  it('carries reviews and reading progress to the other phone', async () => {
    const server = new FakeServer();
    const a = await phone();
    const b = await phone();
    await review(a, 'card1', 1000, 3, true);
    await review(a, 'card2', 1100, 1, true);
    await markChapterOpened(a, 'ch1', 1200);
    await setChapterCompleted(a, 'ch1', 1300, 1300);

    await syncProgress(a, server.api());
    await syncProgress(b, server.api());

    const states = await loadCardStates(b);
    expect([...states.keys()].sort()).toEqual(['card1', 'card2']);
    expect(states.get('card2')).toMatchObject({ lastReview: 1100, scheduler: 'fsrs', data: { at: 1100 } });
    expect(await logUids(b)).toEqual(await logUids(a));
    expect((await loadChapterProgress(b)).get('ch1')).toEqual({ chapterId: 'ch1', openedAt: 1200, completedAt: 1300 });
    expect(await nothingToSend(a)).toBe(true);
    expect(await nothingToSend(b)).toBe(true);
    expect(await getPullCursor(b)).toBe(server.seq);
  });

  it('keeps the most recent review of a card reviewed on both phones, and every review in the history', async () => {
    const server = new FakeServer();
    const a = await phone();
    const b = await phone();
    await review(a, 'card', 2000, 3);
    await review(b, 'card', 1000, 1); // earlier, on the other phone, not yet synced

    await syncProgress(a, server.api());
    await syncProgress(b, server.api());
    await syncProgress(a, server.api());

    for (const db of [a, b]) {
      expect((await loadCardStates(db)).get('card')?.lastReview).toBe(2000);
      expect(await logUids(db)).toHaveLength(2);
      expect(await nothingToSend(db)).toBe(true);
    }
  });

  it('sends a newer local review even when the server sends an older one back', async () => {
    const server = new FakeServer();
    const a = await phone();
    const b = await phone();
    await review(a, 'card', 1000);
    await syncProgress(a, server.api());
    await review(b, 'card', 3000); // b has not pulled a's review yet
    await syncProgress(b, server.api());
    await syncProgress(a, server.api());

    expect((await loadCardStates(a)).get('card')?.lastReview).toBe(3000);
    expect((await loadCardStates(b)).get('card')?.lastReview).toBe(3000);
    expect(server.cards.get('card')?.last_review).toBe(3000);
  });

  it('lets the latest read/unread change win and keeps the latest opening', async () => {
    const server = new FakeServer();
    const a = await phone();
    const b = await phone();
    await setChapterCompleted(a, 'ch', 1000, 1000);
    await syncProgress(a, server.api());
    await syncProgress(b, server.api());
    await setChapterCompleted(b, 'ch', null, 2000); // unmarked later on b
    await markChapterOpened(a, 'ch', 3000); // opened even later on a, still "read" there

    await syncProgress(a, server.api());
    await syncProgress(b, server.api());
    await syncProgress(a, server.api());

    for (const db of [a, b]) {
      expect((await loadChapterProgress(db)).get('ch')).toEqual({ chapterId: 'ch', openedAt: 3000, completedAt: null });
      expect(await nothingToSend(db)).toBe(true);
    }
  });

  it('sends a long history in several pushes', async () => {
    const server = new FakeServer();
    const a = await phone();
    for (let i = 0; i < 1000; i++) await review(a, `card${i % 300}`, 10_000 + i);
    const result = await syncProgress(a, server.api());
    expect(server.logs.size).toBe(1000);
    expect(server.cards.size).toBe(300);
    expect(server.pushes).toBe(4); // 1300 rows, 400 per push
    expect(result.pushed).toBe(1300);
    expect(await nothingToSend(a)).toBe(true);
  });

  it('sends everything again after connecting to another code', async () => {
    const first = new FakeServer();
    const second = new FakeServer();
    const a = await phone();
    await review(a, 'card', 1000);
    await markChapterOpened(a, 'ch', 1100);
    await syncProgress(a, first.api());
    await resetSyncMarkers(a);
    await syncProgress(a, second.api());
    expect(second.cards.size).toBe(1);
    expect(second.logs.size).toBe(1);
    expect(second.chapters.size).toBe(1);
  });

  it('writes nothing once stopped (disconnected while syncing)', async () => {
    const server = new FakeServer();
    const a = await phone();
    const b = await phone();
    await review(a, 'card', 1000);
    await syncProgress(a, server.api());

    await syncProgress(b, server.api(), () => true);
    expect((await loadCardStates(b)).size).toBe(0);
    expect(await getPullCursor(b)).toBe(0);
  });
});
