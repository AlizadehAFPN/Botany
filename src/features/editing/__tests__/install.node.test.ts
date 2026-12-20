import { afterEach, describe, expect, it, jest } from '@jest/globals';

import type { ListedCourse } from '@/catalog/snapshot';
import type { RichText } from '@/catalog/types';
import { courseChoices } from '@/features/content/hooks';
import { loadCatalog } from '@/features/content/load';
import { seedSnapshot } from '@/features/content/seed';
import { loadEnrollments, loadInstalledVersions, loadListing, saveListing, setEnrolled } from '@/features/content/storage';
import { openMigratedDatabase, type TestDatabase } from '@/test/sqlite.node';

import type { QuestionEdit } from '../api';
import { installQuestionEdit } from '../install';

// Downloaded image files are the device's business; the catalog only needs to find bundled ones here.
jest.mock('@/features/content/images', () => ({ imageResolver: () => () => undefined }));

const PLANT = 'plant-anatomy-physiology';
const seed = seedSnapshot(PLANT)!;
const card = seed.cards[5];
const front: RichText = [{ type: 'paragraph', content: [{ text: 'پرسش ' }, { text: 'تازه', bold: true }, { text: '؟' }] }];

const open: TestDatabase[] = [];
afterEach(() => open.splice(0).forEach((db) => db.close()));

/** A phone that studies the bundled course and has the server's list, which names the bundled version. */
async function phone() {
  const t = await openMigratedDatabase();
  open.push(t);
  const db = t.db;
  await setEnrolled(db, PLANT, true);
  const listed: ListedCourse = {
    id: PLANT,
    kind: seed.course.kind,
    title: seed.course.title,
    description: seed.course.description,
    version: seed.version,
    publishedAt: seed.publishedAt,
    chapters: seed.chapters.length,
    cards: seed.cards.length,
    questions: seed.questions.length,
    bytes: 1000,
    contentHash: seed.contentHash,
    schemaVersion: seed.schemaVersion,
    enrolled: true,
    archived: false,
  };
  await saveListing(db, [listed]);
  return db;
}

function edit(base = { version: seed.version, contentHash: seed.contentHash }): QuestionEdit {
  return { card: { id: card.id, front }, base, version: { version: seed.version + 1, contentHash: 'edited0000000001', publishedAt: seed.publishedAt + 1 } };
}

describe('installing an edited question', () => {
  it('changes the phone’s copy of the course, so the catalog shows the new question at once', async () => {
    const db = await phone();
    expect(await installQuestionEdit(db, PLANT, edit())).toBe(true);

    const installed = await loadInstalledVersions(db);
    expect(installed.get(PLANT)).toEqual({ version: seed.version + 1, contentHash: 'edited0000000001' });
    const catalog = await loadCatalog(db);
    expect(catalog.card(card.id)?.front).toEqual(front);
    expect(catalog.card(seed.cards[6].id)).toEqual(seed.cards[6]);

    // The course does not read as waiting for an update: the list names the version the phone has.
    const listing = await loadListing(db);
    expect(listing[0]).toMatchObject({ version: seed.version + 1, contentHash: 'edited0000000001', publishedAt: seed.publishedAt + 1 });
    const [choice] = courseChoices(listing, await loadEnrollments(db), installed);
    expect(choice.updateWaiting).toBe(false);
  });

  it('leaves a phone with another version alone: it syncs instead', async () => {
    const db = await phone();
    expect(await installQuestionEdit(db, PLANT, edit({ version: seed.version + 3, contentHash: 'other00000000000' }))).toBe(false);
    expect((await loadInstalledVersions(db)).size).toBe(0);
    expect((await loadCatalog(db)).card(card.id)?.front).toEqual(card.front);
  });

  it('does nothing when nothing was published or the phone already has the new version', async () => {
    const db = await phone();
    expect(await installQuestionEdit(db, PLANT, { ...edit(), version: null })).toBe(true);
    expect((await loadInstalledVersions(db)).size).toBe(0);

    await installQuestionEdit(db, PLANT, edit());
    const again = { ...edit(), card: { id: card.id, front: [{ type: 'paragraph', content: [{ text: 'دیگر' }] }] as RichText } };
    expect(await installQuestionEdit(db, PLANT, again)).toBe(true);
    expect((await loadCatalog(db)).card(card.id)?.front).toEqual(front);
  });
});
