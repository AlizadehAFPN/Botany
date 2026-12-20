import { afterEach, describe, expect, it, jest } from '@jest/globals';

import type { CourseSnapshot, ListedCourse, SnapshotImage } from '@/catalog/snapshot';
import { withWriteLock } from '@/db/writeLock';
import { openMigratedDatabase, type TestDatabase } from '@/test/sqlite.node';

import { courseChoices } from '../hooks';
import { loadCatalog } from '../load';
import { seedImage, seedSnapshot } from '../seed';
import { loadEnrollments, loadInstalledVersions, loadListing, setEnrolled } from '../storage';
import { syncCourses, type ContentApi, type EnrollmentChange, type ImageStore } from '../sync';

// Downloaded image files are the device's business; the catalog only needs to find bundled ones here.
jest.mock('../images', () => ({ imageResolver: () => () => undefined }));

const PLANT = 'plant-anatomy-physiology';
const CHEMISTRY = 'chemistry';
const PHYSIOLOGY = 'physiology';

/** The server's courses and one account's enrollments, as the Worker keeps them. */
class FakeServer implements ContentApi {
  courses = new Map<string, { versions: CourseSnapshot[]; archived: boolean }>();
  enrolled = new Set<string>();
  served: string[] = [];

  publish(snapshot: CourseSnapshot) {
    const course = this.courses.get(snapshot.courseId) ?? { versions: [], archived: false };
    course.versions.push(snapshot);
    this.courses.set(snapshot.courseId, course);
  }

  async catalog(): Promise<ListedCourse[]> {
    return [...this.courses.entries()]
      .filter(([id, c]) => !c.archived || this.enrolled.has(id))
      .map(([id, c]) => {
        const s = c.versions[c.versions.length - 1];
        return {
          id,
          kind: s.course.kind,
          title: s.course.title,
          description: s.course.description,
          version: s.version,
          publishedAt: s.publishedAt,
          chapters: s.chapters.length,
          cards: s.cards.length,
          questions: s.questions.length,
          bytes: 1000,
          contentHash: s.contentHash,
          schemaVersion: s.schemaVersion,
          enrolled: this.enrolled.has(id),
          archived: c.archived,
        };
      });
  }

  async enrollments({ enroll, unenroll }: EnrollmentChange): Promise<ListedCourse[]> {
    for (const id of enroll) if (this.courses.has(id) && !this.courses.get(id)!.archived) this.enrolled.add(id);
    for (const id of unenroll) this.enrolled.delete(id);
    return this.catalog();
  }

  async snapshot(courseId: string, version: number): Promise<CourseSnapshot> {
    this.served.push(`${courseId}@${version}`);
    const s = this.courses.get(courseId)?.versions.find((v) => v.version === version);
    if (!s) throw new Error('404');
    return JSON.parse(JSON.stringify(s)) as CourseSnapshot;
  }

  imageRequest(sha256: string) {
    return { url: `https://example.test/v1/images/${sha256}`, headers: { Authorization: 'Bearer code' } };
  }
}

/** Image files on the phone, by fingerprint. */
class FakeImages implements ImageStore {
  files = new Set<string>();
  downloads: string[] = [];
  has = (image: SnapshotImage) => seedImage(image.sha256) !== undefined || this.files.has(image.sha256);
  download = async (image: SnapshotImage) => {
    this.downloads.push(image.sha256);
    this.files.add(image.sha256);
  };
  prune = (keep: ReadonlySet<string>) => {
    for (const sha of this.files) if (!keep.has(sha)) this.files.delete(sha);
  };
}

const sha = (c: string) => c.repeat(64);

function image(c: string): SnapshotImage {
  return { sha256: sha(c), bytes: 100, width: 10, height: 10, type: 'image/png' };
}

/** A new version of a bundled course: one card reworded and one new image. */
function nextVersion(courseId: string, changes: Partial<CourseSnapshot> = {}): CourseSnapshot {
  const s = JSON.parse(JSON.stringify(seedSnapshot(courseId))) as CourseSnapshot;
  s.version = 2;
  s.contentHash = 'changed000000002';
  if (s.cards.length > 0) s.cards[0].backText = 'reworded';
  s.images[`courses/${courseId}/new.png`] = image('f');
  return { ...s, ...changes };
}

/** A course the app does not ship with. */
function newCourse(id: string, images: SnapshotImage[]): CourseSnapshot {
  const base = JSON.parse(JSON.stringify(seedSnapshot(CHEMISTRY))) as CourseSnapshot;
  return {
    ...base,
    courseId: id,
    contentHash: `${id}-hash`.padEnd(16, '0').slice(0, 16),
    course: { ...base.course, id, title: `Course ${id}`, chapterIds: [] },
    chapters: [],
    images: Object.fromEntries(images.map((img, i) => [`courses/${id}/${i}.png`, img])),
  };
}

function serverWithSeed(): FakeServer {
  const server = new FakeServer();
  server.publish(seedSnapshot(PLANT)!);
  server.publish(seedSnapshot(CHEMISTRY)!);
  return server;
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

const studied = async (db: Db) =>
  (await loadEnrollments(db))
    .filter((e) => e.enrolled)
    .map((e) => e.courseId)
    .sort();
const pending = async (db: Db) => (await loadEnrollments(db)).filter((e) => e.pending).map((e) => e.courseId);
const join = (db: Db, id: string, on = true) => withWriteLock(() => setEnrolled(db, id, on));

describe('courses on a phone', () => {
  it('starts with the bundled courses, and downloads nothing the server has the same', async () => {
    const server = serverWithSeed();
    server.enrolled = new Set([PLANT, CHEMISTRY]);
    const db = await phone();
    const before = await loadCatalog(db);
    expect(before.courses.map((c) => c.id)).toEqual([PLANT, CHEMISTRY]);
    expect(before.totals.cards).toBe(seedSnapshot(PLANT)!.cards.length + seedSnapshot(CHEMISTRY)!.cards.length);

    const images = new FakeImages();
    expect(await syncCourses(db, server, images)).toEqual({ installed: 0, removed: 0, repaired: 0 });
    expect(server.served).toEqual([]);
    expect(images.downloads).toEqual([]);
    expect((await loadCatalog(db)).key).toBe(before.key);
  });

  it('tells the server which courses a phone with progress studies', async () => {
    const server = serverWithSeed();
    const db = await phone();
    // As migration 4 leaves a phone that already had progress.
    await db.execAsync('UPDATE enrollment SET pending = 1');
    await syncCourses(db, server, new FakeImages());
    expect([...server.enrolled].sort()).toEqual([CHEMISTRY, PLANT]);
    expect(await pending(db)).toEqual([]);
    expect(await studied(db)).toEqual([CHEMISTRY, PLANT]);
  });

  it("takes the server's word when nothing changed on the phone", async () => {
    const server = serverWithSeed();
    server.enrolled = new Set([PLANT]);
    const db = await phone();
    await syncCourses(db, server, new FakeImages());
    expect(await studied(db)).toEqual([PLANT]);
    expect((await loadCatalog(db)).courses.map((c) => c.id)).toEqual([PLANT]);
  });

  it('downloads a new version with only the images it does not have, and shows it', async () => {
    const server = serverWithSeed();
    server.enrolled = new Set([PLANT, CHEMISTRY]);
    server.publish(nextVersion(PLANT));
    const db = await phone();
    const images = new FakeImages();

    expect(await syncCourses(db, server, images)).toEqual({ installed: 1, removed: 0, repaired: 0 });
    expect(server.served).toEqual([`${PLANT}@2`]);
    expect(images.downloads).toEqual([sha('f')]);
    const catalog = await loadCatalog(db);
    expect(catalog.versions.get(PLANT)).toEqual({ version: 2, contentHash: 'changed000000002' });
    expect(catalog.card(seedSnapshot(PLANT)!.cards[0].id)?.backText).toBe('reworded');

    // Up to date now: the next sync downloads nothing.
    server.served = [];
    await syncCourses(db, server, images);
    expect(server.served).toEqual([]);
    expect(images.files).toEqual(new Set([sha('f')]));
  });

  it('downloads a course joined on the phone, and removes it with its images once left', async () => {
    const server = serverWithSeed();
    server.enrolled = new Set([PLANT, CHEMISTRY]);
    server.publish(newCourse('genetics', [image('a'), image('b')]));
    const db = await phone();
    const images = new FakeImages();
    await syncCourses(db, server, images);
    expect((await loadListing(db)).map((c) => c.id)).toEqual([PLANT, CHEMISTRY, 'genetics']);

    await join(db, 'genetics');
    expect((await loadCatalog(db)).course('genetics')).toBeUndefined(); // not on the phone yet
    await syncCourses(db, server, images);
    expect(server.enrolled.has('genetics')).toBe(true);
    expect(images.files).toEqual(new Set([sha('a'), sha('b')]));
    expect((await loadCatalog(db)).courses.map((c) => c.id)).toEqual([PLANT, CHEMISTRY, 'genetics']);

    await join(db, 'genetics', false);
    expect((await loadCatalog(db)).course('genetics')).toBeUndefined(); // gone at once
    expect(await syncCourses(db, server, images)).toEqual({ installed: 0, removed: 1, repaired: 0 });
    expect(server.enrolled.has('genetics')).toBe(false);
    expect(images.files).toEqual(new Set());
    expect((await loadInstalledVersions(db)).size).toBe(0);
  });

  it('downloads again an image a course on the phone has lost', async () => {
    const server = serverWithSeed();
    server.enrolled = new Set([PLANT, CHEMISTRY]);
    server.publish(nextVersion(PLANT));
    const db = await phone();
    const images = new FakeImages();
    await syncCourses(db, server, images);
    images.files.delete(sha('f'));
    images.downloads = [];

    expect(await syncCourses(db, server, images)).toEqual({ installed: 0, removed: 0, repaired: 1 });
    expect(server.served).toEqual([`${PLANT}@2`]); // the course itself is not downloaded again
    expect(images.downloads).toEqual([sha('f')]);
  });

  it('keeps a change made while offline until the server has it', async () => {
    const server = serverWithSeed();
    server.enrolled = new Set([PLANT, CHEMISTRY]);
    const db = await phone();
    await join(db, CHEMISTRY, false);
    // The server still lists chemistry as studied, but that is what the phone is about to change.
    expect(await studied(db)).toEqual([PLANT]);
    await syncCourses(db, server, new FakeImages());
    expect(server.enrolled.has(CHEMISTRY)).toBe(false);
    expect(await studied(db)).toEqual([PLANT]);
    expect(await pending(db)).toEqual([]);
  });

  it('leaves a course made for a newer app as the phone has it', async () => {
    const server = serverWithSeed();
    server.enrolled = new Set([PLANT, CHEMISTRY]);
    server.publish(nextVersion(PLANT, { schemaVersion: 99 }));
    const db = await phone();
    await syncCourses(db, server, new FakeImages());
    expect(server.served).toEqual([]);
    expect((await loadCatalog(db)).versions.get(PLANT)?.version).toBe(1);
  });

  it('rejects a course file that is not what the list promised', async () => {
    const server = serverWithSeed();
    server.enrolled = new Set([PLANT]);
    server.publish(nextVersion(PLANT));
    server.snapshot = async () => ({ ...seedSnapshot(PLANT)!, version: 2 });
    const db = await phone();
    await expect(syncCourses(db, server, new FakeImages())).rejects.toMatchObject({ kind: 'server' });
    expect((await loadInstalledVersions(db)).size).toBe(0);
  });

  it('writes nothing once stopped (disconnected while syncing)', async () => {
    const server = serverWithSeed();
    server.enrolled = new Set([PLANT]);
    const db = await phone();
    await syncCourses(db, server, new FakeImages(), () => true);
    expect(await studied(db)).toEqual([CHEMISTRY, PLANT]);
    expect(await loadListing(db)).toEqual([]);
  });
});

describe('the course list', () => {
  it('offers the bundled courses before the first sync', async () => {
    const db = await phone();
    const choices = courseChoices([], await loadEnrollments(db), new Map());
    expect(choices.map((c) => [c.course.id, c.enrolled, c.onPhone])).toEqual([
      [PLANT, true, true],
      [CHEMISTRY, true, true],
      // Bundled, but only studied once the person adds it.
      [PHYSIOLOGY, false, true],
    ]);
  });

  it("follows the server's list, and says what is waiting", async () => {
    const server = serverWithSeed();
    server.enrolled = new Set([PLANT]);
    server.publish(nextVersion(PLANT));
    server.publish(newCourse('genetics', []));
    const listing = await server.catalog();
    const choices = courseChoices(listing, [{ courseId: PLANT, enrolled: true, changedAt: 1, pending: false }], new Map());
    expect(choices.map((c) => [c.course.id, c.enrolled, c.onPhone, c.updateWaiting])).toEqual([
      [PLANT, true, true, true],
      [CHEMISTRY, false, true, false],
      ['genetics', false, false, false],
    ]);
  });
});
