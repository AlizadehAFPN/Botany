/**
 * The whole server API against a running Worker: accounts, authoring, publishing, what the
 * app downloads, and progress sync with exams. Makes its own course and accounts, so it can
 * run again and again on the same database. Run it against a local server only:
 *
 *   (cd server/sync && npx wrangler@4 d1 migrations apply botany-sync --local && npx wrangler@4 dev --port 8787)
 *   node --import tsx --test server/sync/test/api.e2e.ts
 *
 * SYNC_TEST_URL picks another server; the admin token is read from server/sync/.dev.vars.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { before, describe, test } from 'node:test';

import type { DraftCourse } from '../../../packages/content-core/src/draft';
import { buildSnapshot } from '../../../packages/content-core/src/publish';
import type { CourseSnapshot } from '../../../packages/content-core/src/snapshot';
import { adminServer, call, AdminError, type AdminServer } from '../../../scripts/content/server';

const URL = (process.env.SYNC_TEST_URL ?? 'http://127.0.0.1:8787').replace(/\/+$/, '');
const TOKEN_FILE = path.join(__dirname, '..', '.dev.vars');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PNG_SHA = createHash('sha256').update(PNG).digest('hex');

let admin: AdminServer;
const courseId = `t${Date.now().toString(36)}`;
const enc = encodeURIComponent;

/** An app call with a sync code. */
async function app(code: string | null, method: string, pathname: string, body?: unknown) {
  const response = await fetch(`${URL}${pathname}`, {
    method,
    headers: {
      ...(code ? { Authorization: `Bearer ${code}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const type = response.headers.get('Content-Type') ?? '';
  const data = type.includes('json') ? await response.json() : new Uint8Array(await response.arrayBuffer());
  return { status: response.status, headers: response.headers, data: data as any };
}

async function rejects(promise: Promise<unknown>, status: number, code: string) {
  await assert.rejects(promise, (e: unknown) => {
    assert.ok(e instanceof AdminError, String(e));
    assert.equal(e.status, status, e.message);
    assert.equal(e.code, code, e.message);
    return true;
  });
}

async function newAccount(label: string, courses?: string[]) {
  const { code, account } = await call<{ code: string; account: { id: string } }>(admin, 'POST', '/admin/v1/accounts', { label, courses });
  return { code, id: account.id };
}

async function draftOf(id = courseId) {
  return call<{ draft: DraftCourse; published: string[] }>(admin, 'GET', `/admin/v1/courses/${enc(id)}`);
}

async function publish(note?: string) {
  const { draft } = await draftOf();
  const { versions } = await call<{ versions: { version: number }[] }>(admin, 'GET', `/admin/v1/courses/${enc(courseId)}/versions`);
  const previous = versions[0]
    ? await call<CourseSnapshot>(admin, 'GET', `/admin/v1/courses/${enc(courseId)}/versions/${versions[0].version}`)
    : null;
  const built = await buildSnapshot(draft, { version: (versions[0]?.version ?? 0) + 1, publishedAt: Date.now(), previous });
  assert.deepEqual(built.problems.errors, []);
  assert.ok(built.snapshot);
  const result = await call<{ version: { version: number; contentHash: string } }>(admin, 'POST', `/admin/v1/courses/${enc(courseId)}/versions`, {
    snapshot: built.snapshot,
    note,
  });
  return { ...result.version, snapshot: built.snapshot, removed: built.removed };
}

before(async () => {
  admin = adminServer(URL, TOKEN_FILE);
  const reachable = await fetch(`${URL}/v1/account`).catch(() => null);
  if (!reachable) throw new Error(`no server at ${URL}: start it first (see the top of this file)`);
});

describe('accounts', () => {
  test('nobody can make a sync code from the app', async () => {
    const r = await app(null, 'POST', '/v1/account');
    assert.equal(r.status, 403);
    assert.equal(r.data.error, 'invite_only');
  });

  test('admin routes need the admin token', async () => {
    await rejects(call({ ...admin, token: 'x'.repeat(64) }, 'GET', '/admin/v1/courses'), 401, 'unauthorized');
    const r = await fetch(`${URL}/admin/v1/courses`);
    assert.equal(r.status, 401);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), null, 'admin routes send no CORS headers');
  });

  test('a code made in the panel signs in, stored only as its hash', async () => {
    const { code, id } = await newAccount('Test person');
    assert.match(code, /^[0-9A-HJKMNP-TV-Z]{24}$/);
    assert.equal(id, createHash('sha256').update(code).digest('hex'));
    assert.equal((await app(code, 'GET', '/v1/account')).status, 200);
    // Same forgiving rules as the app: lower case, dashes, O for 0.
    const sloppy = code.toLowerCase().replace(/(.{4})/g, '$1-').replace(/0/g, 'o');
    assert.equal((await app(sloppy, 'GET', '/v1/account')).status, 200);
    assert.equal((await app('0123456789ABCDEFGHJKMNPQ', 'GET', '/v1/account')).status, 401);
  });

  test('a turned-off code is refused until turned on again', async () => {
    const { code, id } = await newAccount('Turned off');
    await call(admin, 'PATCH', `/admin/v1/accounts/${id}`, { disabled: true });
    const r = await app(code, 'GET', '/v1/catalog');
    assert.equal(r.status, 403);
    assert.equal(r.data.error, 'account_disabled');
    await call(admin, 'PATCH', `/admin/v1/accounts/${id}`, { disabled: false, label: 'Back on' });
    assert.equal((await app(code, 'GET', '/v1/catalog')).status, 200);
  });
});

describe('authoring and publishing', () => {
  const imageKey = `courses/${courseId}/ch1/images/dot.png`;
  let cards: string[] = [];
  let questionId = '';

  test('a course with chapters, cards, a question, an image and a figure', async () => {
    const created = await call<{ course: { id: string; assetDir: string; position: number } }>(admin, 'POST', '/admin/v1/courses', {
      id: courseId,
      title: 'درس آزمایشی',
      subtitle: 'برای تست',
      color: '#2E7D32',
      description: 'توضیح **درس**',
    });
    assert.equal(created.course.assetDir, `courses/${courseId}`);
    await rejects(call(admin, 'POST', '/admin/v1/courses', { id: courseId, title: 'again' }), 409, 'id_taken');

    await call(admin, 'POST', `/admin/v1/courses/${courseId}/chapters`, { localId: 'ch1', title: 'فصل یک', summary: 'خلاصهٔ فصل ۱' });
    await call(admin, 'POST', `/admin/v1/courses/${courseId}/chapters`, { localId: 'ch2', title: 'فصل دو', section: '۲-۱' });
    await rejects(call(admin, 'POST', `/admin/v1/courses/${courseId}/chapters`, { localId: 'ch1', title: 'x' }), 409, 'id_taken');

    const put = await call<{ stored: boolean }>(admin, 'PUT', `/admin/v1/blobs/${PNG_SHA}`, new Uint8Array(PNG), 'image/png');
    assert.equal(typeof put.stored, 'boolean');
    await rejects(call(admin, 'PUT', `/admin/v1/blobs/${'0'.repeat(64)}`, new Uint8Array(PNG), 'image/png'), 400, 'sha256_mismatch');
    // The panel shows course images through the admin token, never a sync code.
    const preview = await fetch(`${URL}/admin/v1/images/${PNG_SHA}`, { headers: { Authorization: `Bearer ${admin.token}` } });
    assert.equal(preview.status, 200);
    assert.equal(preview.headers.get('Content-Type'), 'image/png');
    assert.deepEqual(Buffer.from(await preview.arrayBuffer()), PNG);
    assert.equal((await fetch(`${URL}/admin/v1/images/${PNG_SHA}`)).status, 401);
    assert.equal((await fetch(`${URL}/admin/v1/images/${'a'.repeat(64)}`, { headers: { Authorization: `Bearer ${admin.token}` } })).status, 404);
    await rejects(
      call(admin, 'POST', `/admin/v1/courses/${courseId}/images`, { key: imageKey, sha256: '1'.repeat(64), bytes: 1, width: 1, height: 1, contentType: 'image/png' }),
      409,
      'blob_missing',
    );
    await call(admin, 'POST', `/admin/v1/courses/${courseId}/images`, {
      key: imageKey,
      sha256: PNG_SHA,
      bytes: PNG.length,
      width: 1,
      height: 1,
      contentType: 'image/png',
    });

    for (const front of ['کارت یک ![نقطه](images/dot.png)', 'کارت دو', 'کارت سه']) {
      const r = await call<{ card: { id: string; position: number } }>(admin, 'POST', `/admin/v1/courses/${courseId}/cards`, {
        chapterId: 'ch1',
        front,
        back: `پشت ${front}`,
        tags: ['t'],
      });
      assert.match(r.card.id, /^c-[a-z2-9]{6}$/);
      cards.push(r.card.id);
    }
    const q = await call<{ question: { id: string } }>(admin, 'POST', `/admin/v1/courses/${courseId}/questions`, {
      chapterId: 'ch1',
      type: 'choice',
      prompt: 'کدام درست است؟',
      options: ['الف', 'ب', 'ج'],
      answer: 2,
    });
    questionId = q.question.id;
    await call(admin, 'PUT', `/admin/v1/courses/${courseId}/figures`, {
      imageKey,
      chapterId: 'ch1',
      width: 1,
      height: 1,
      radius: 0.2,
      labels: [{ n: 1, x: 0.5, y: 0.5, name: 'نقطه' }],
    });

    // Reorder, edit, move.
    await call(admin, 'POST', `/admin/v1/courses/${courseId}/cards/order`, { chapterId: 'ch1', ids: [...cards].reverse() });
    await call(admin, 'PATCH', `/admin/v1/courses/${courseId}/cards/${cards[1]}`, { back: 'پشت تازه', chapterId: 'ch2' });
    const { draft } = await draftOf();
    const ch1 = draft.cards.filter((c) => c.chapterId === 'ch1').sort((a, b) => a.position - b.position).map((c) => c.id);
    assert.deepEqual(ch1, [cards[2], cards[0]]);
    const moved = draft.cards.find((c) => c.id === cards[1])!;
    assert.equal(moved.chapterId, 'ch2');
    assert.equal(moved.back, 'پشت تازه');
    assert.equal(draft.images.length, 1);
    assert.equal(draft.figures.length, 1);
    assert.equal(draft.questions[0].answer, 2);
  });

  test('publishing makes version 1, and refuses stale, unchanged or altered snapshots', async () => {
    const v1 = await publish('first');
    assert.equal(v1.version, 1);
    assert.equal(v1.snapshot.cards.length, 3);
    assert.equal(v1.snapshot.images[imageKey].sha256, PNG_SHA);

    const { draft } = await draftOf();
    const again = await buildSnapshot(draft, { version: 2, publishedAt: Date.now() });
    await rejects(call(admin, 'POST', `/admin/v1/courses/${courseId}/versions`, { snapshot: again.snapshot }), 409, 'unchanged');
    const stale = await buildSnapshot(draft, { version: 1, publishedAt: Date.now() });
    await rejects(call(admin, 'POST', `/admin/v1/courses/${courseId}/versions`, { snapshot: stale.snapshot }), 409, 'version_conflict');
    const altered = { ...again.snapshot!, cards: again.snapshot!.cards.slice(1) };
    await rejects(call(admin, 'POST', `/admin/v1/courses/${courseId}/versions`, { snapshot: altered }), 400, 'content_hash_mismatch');
  });

  test('published items can be archived but not deleted', async () => {
    const { published } = await draftOf();
    assert.ok(published.includes(cards[0]) && published.includes(`${courseId}.ch1`) && published.includes(questionId));
    await rejects(call(admin, 'DELETE', `/admin/v1/courses/${courseId}/cards/${cards[0]}`), 409, 'published');
    await rejects(call(admin, 'DELETE', `/admin/v1/courses/${courseId}/chapters/ch1`), 409, 'published');
    await rejects(call(admin, 'DELETE', `/admin/v1/courses/${courseId}`), 409, 'published');
    await call(admin, 'PATCH', `/admin/v1/courses/${courseId}/cards/${cards[0]}`, { archived: true });

    const extra = await call<{ card: { id: string } }>(admin, 'POST', `/admin/v1/courses/${courseId}/cards`, { chapterId: 'ch2', front: 'موقت', back: 'موقت' });
    await call(admin, 'DELETE', `/admin/v1/courses/${courseId}/cards/${extra.card.id}`);

    // The whole-draft upload may not drop a published card either.
    const { draft } = await draftOf();
    const without = { ...draft, cards: draft.cards.filter((c) => c.id !== cards[2]) };
    await rejects(call(admin, 'PUT', `/admin/v1/courses/${courseId}/draft`, without), 409, 'would_drop_published');

    const v2 = await publish('archived one card');
    assert.equal(v2.version, 2);
    assert.equal(v2.snapshot.cards.length, 2);
    assert.deepEqual(v2.removed.map((r) => r.id), [cards[0]]);
  });

  test('an older version can be published again as the newest', async () => {
    const r = await call<{ version: { version: number; contentHash: string } }>(admin, 'POST', `/admin/v1/courses/${courseId}/versions/1/republish`, {});
    const { versions } = await call<{ versions: { version: number; contentHash: string; note: string }[] }>(admin, 'GET', `/admin/v1/courses/${courseId}/versions`);
    assert.equal(r.version.version, 3);
    assert.equal(versions[0].contentHash, versions[2].contentHash);
    assert.equal(versions[0].note, 'Version 1 again');
  });

  test('a course never published can be deleted', async () => {
    const id = `${courseId}x`;
    await call(admin, 'POST', '/admin/v1/courses', { id, title: 'پاک‌شدنی' });
    await call(admin, 'POST', `/admin/v1/courses/${id}/chapters`, { localId: 'a', title: 'الف' });
    await call(admin, 'DELETE', `/admin/v1/courses/${id}`);
    await rejects(call(admin, 'GET', `/admin/v1/courses/${id}`), 404, 'course_not_found');
  });

  test('the course list shows counts, the latest version and unpublished changes', async () => {
    const { courses } = await call<{ courses: { id: string; counts: Record<string, number>; latest: { version: number }; unpublishedChanges: boolean }[] }>(
      admin,
      'GET',
      '/admin/v1/courses',
    );
    const mine = courses.find((c) => c.id === courseId)!;
    assert.equal(mine.latest.version, 3);
    assert.equal(mine.counts.cards, 2);
    assert.equal(mine.counts.chapters, 2);
    assert.equal(mine.unpublishedChanges, false);
    await call(admin, 'PATCH', `/admin/v1/courses/${courseId}/chapters/ch2`, { summary: 'خلاصهٔ تازه' });
    const after = await call<{ courses: { id: string; unpublishedChanges: boolean }[] }>(admin, 'GET', '/admin/v1/courses');
    assert.equal(after.courses.find((c) => c.id === courseId)!.unpublishedChanges, true);
  });
});

describe('what the app downloads', () => {
  test('catalog, enrollment, course files and images', async () => {
    const { code } = await newAccount('Student');
    let r = await app(code, 'GET', '/v1/catalog');
    assert.equal(r.status, 200);
    let mine = r.data.courses.find((c: { id: string }) => c.id === courseId);
    assert.equal(mine.enrolled, false);
    assert.equal(mine.version, 3);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), '*');

    r = await app(code, 'POST', '/v1/enrollments', { enroll: [courseId, 'no-such-course'] });
    mine = r.data.courses.find((c: { id: string }) => c.id === courseId);
    assert.equal(mine.enrolled, true);

    const file = await app(code, 'GET', `/v1/courses/${courseId}/versions/3`);
    assert.equal(file.status, 200);
    assert.match(file.headers.get('Cache-Control') ?? '', /immutable/);
    assert.equal(file.data.courseId, courseId);
    assert.equal(file.data.version, 3);
    assert.equal(file.data.cards.length, 3);
    // The list says which content the latest version has, so a phone that has it downloads nothing.
    assert.equal(mine.contentHash, file.data.contentHash);
    assert.equal(mine.schemaVersion, file.data.schemaVersion);
    assert.equal((await app(code, 'GET', `/v1/courses/${courseId}/versions/99`)).status, 404);
    assert.equal((await app(null, 'GET', `/v1/courses/${courseId}/versions/3`)).status, 401);

    const image = await app(code, 'GET', `/v1/images/${PNG_SHA}`);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('Content-Type'), 'image/png');
    assert.deepEqual(Buffer.from(image.data), PNG);
    assert.equal((await app(code, 'GET', `/v1/images/${'a'.repeat(64)}`)).status, 404);
  });

  test('an archived course stays only for those who study it', async () => {
    const student = await newAccount('Enrolled', [courseId]);
    const other = await newAccount('Not enrolled');
    await call(admin, 'PATCH', `/admin/v1/courses/${courseId}`, { archived: true });
    try {
      const a = await app(student.code, 'GET', '/v1/catalog');
      const kept = a.data.courses.find((c: { id: string }) => c.id === courseId);
      assert.equal(kept.archived, true);
      assert.equal(kept.enrolled, true);
      const b = await app(other.code, 'GET', '/v1/catalog');
      assert.equal(b.data.courses.find((c: { id: string }) => c.id === courseId), undefined);
      const join = await app(other.code, 'POST', '/v1/enrollments', { enroll: [courseId] });
      assert.equal(join.data.courses.find((c: { id: string }) => c.id === courseId), undefined, 'an archived course cannot be joined');
      const leave = await app(student.code, 'POST', '/v1/enrollments', { unenroll: [courseId] });
      assert.equal(leave.data.courses.find((c: { id: string }) => c.id === courseId), undefined);
    } finally {
      await call(admin, 'PATCH', `/admin/v1/courses/${courseId}`, { archived: false });
    }
  });
});

describe('progress sync', () => {
  const exam = (id: string, itemsBytes = 200) => ({
    id,
    title: 'آزمون',
    config: JSON.stringify({ count: 2 }),
    items: JSON.stringify([{ pad: 'x'.repeat(itemsBytes) }]),
    answers: JSON.stringify([{ position: 0, source_id: 'q-1', response: '{"choice":1}', outcome: 'correct', answered_at: 5 }]),
    started_at: 1,
    finished_at: 9,
    score: 1,
    correct_count: 1,
    total: 1,
  });

  async function pullAll(code: string) {
    const pages = [];
    let after = 0;
    for (;;) {
      const r = await app(code, 'GET', `/v1/pull?after=${after}`);
      assert.equal(r.status, 200);
      pages.push(r.data);
      after = r.data.cursor;
      if (!r.data.more) return pages;
    }
  }

  test('cards, reviews, chapters and exams reach the other phone; deleted exams stay deleted', async () => {
    const { code } = await newAccount('Two phones');
    const card = { card_id: 'c-aaaaaa', due: 100, scheduler: 'fsrs', data: '{}', reps: 1, lapses: 0, last_review: 50 };
    let r = await app(code, 'POST', '/v1/push', {
      cards: [card],
      logs: [{ uid: 'u1', card_id: 'c-aaaaaa', rating: 3, was_new: 1, reviewed_at: 50, duration_ms: 900 }],
      chapters: [{ chapter_id: 'x.ch1', opened_at: 10, completed_at: null, completed_updated_at: null }],
      exams: [exam('e1'), exam('e2')],
    });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.cards, [card]);

    // An older state of the card loses, and is answered with the newer one.
    r = await app(code, 'POST', '/v1/push', { cards: [{ ...card, reps: 9, last_review: 10 }], exam_deletes: ['e2'] });
    assert.equal(r.data.cards[0].reps, 1);

    // A phone that still has e2 sends it again: it stays deleted.
    await app(code, 'POST', '/v1/push', { exams: [exam('e2')] });

    const pages = await pullAll(code);
    const exams = pages.flatMap((p) => p.exams);
    const e1 = exams.find((e) => e.id === 'e1');
    const e2 = exams.find((e) => e.id === 'e2');
    assert.equal(e1.deleted, 0);
    assert.equal(e1.items, exam('e1').items);
    assert.equal(e2.deleted, 1);
    assert.equal(e2.items, null);
    assert.equal(pages.flatMap((p) => p.logs).length, 1);
    assert.equal(pages.flatMap((p) => p.chapters).length, 1);
  });

  test('bad exams are refused', async () => {
    const { code } = await newAccount('Bad exam');
    for (const bad of [{ ...exam('e'), items: 'not json' }, { ...exam('e'), score: 2 }, { ...exam('e'), answers: '[{"position":0}]' }]) {
      const r = await app(code, 'POST', '/v1/push', { exams: [bad] });
      assert.equal(r.status, 400, JSON.stringify(r.data));
    }
  });

  test('large exams are pulled a few at a time', async () => {
    const { code } = await newAccount('Big exams');
    for (let i = 0; i < 3; i++) {
      const r = await app(code, 'POST', '/v1/push', { exams: [exam(`big${i}`, 700_000)] });
      assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    const pages = await pullAll(code);
    assert.deepEqual(pages.map((p) => p.exams.length), [2, 1]);
  });

  test("the panel sees a person's activity and exams", async () => {
    const { code, id } = await newAccount('Active', [courseId]);
    const { draft } = await draftOf();
    const cardId = draft.cards.find((c) => !c.archived)!.id;
    const now = Date.now();
    await app(code, 'POST', '/v1/push', {
      cards: [{ card_id: cardId, due: now - 1000, scheduler: 'fsrs', data: '{}', reps: 1, lapses: 0, last_review: now - 5000 }],
      logs: [
        { uid: 'a1', card_id: cardId, rating: 1, was_new: 1, reviewed_at: now - 6000, duration_ms: 60_000 },
        { uid: 'a2', card_id: cardId, rating: 3, was_new: 0, reviewed_at: now - 5000, duration_ms: 60_000 },
      ],
      chapters: [{ chapter_id: `${courseId}.ch1`, opened_at: now, completed_at: now, completed_updated_at: now }],
      exams: [exam('ex1')],
    });
    const detail = await call<any>(admin, 'GET', `/admin/v1/accounts/${id}?tz=210`);
    const course = detail.courses.find((c: { id: string }) => c.id === courseId);
    assert.equal(course.enrolled, true);
    assert.deepEqual(course.cards, { total: 2, studied: 1, due: 1 });
    assert.deepEqual(course.chapters, { total: 2, done: 1 });
    const today = detail.days.at(-1);
    assert.equal(today.reviews, 2);
    assert.equal(today.again, 1);
    assert.equal(today.minutes, 2);
    assert.equal(detail.exams[0].id, 'ex1');
    const one = await call<any>(admin, 'GET', `/admin/v1/accounts/${id}/exams/ex1`);
    assert.equal(one.exam.answers[0].outcome, 'correct');

    const { accounts } = await call<any>(admin, 'GET', '/admin/v1/accounts');
    const listed = accounts.find((a: { id: string }) => a.id === id);
    assert.equal(listed.label, 'Active');
    assert.deepEqual(listed.courses, [courseId]);
    assert.equal(listed.stats.reviews, 2);
    assert.equal(listed.stats.exams, 1);

    // Enrollment from the panel.
    await call(admin, 'DELETE', `/admin/v1/accounts/${id}/enrollments/${courseId}`);
    assert.equal((await app(code, 'GET', '/v1/catalog')).data.courses.find((c: { id: string }) => c.id === courseId).enrolled, false);
    await call(admin, 'PUT', `/admin/v1/accounts/${id}/enrollments/${courseId}`);
    assert.equal((await app(code, 'GET', '/v1/catalog')).data.courses.find((c: { id: string }) => c.id === courseId).enrolled, true);
  });
});

// Only the checks before the model: answering costs neurons from the day's allowance, so that is tried by hand.
describe('questions about the notes', () => {
  const question = (messages: unknown) => ({ page: 'فصل «غشای پلاسمایی»', notes: 'جزوه', related: 'بقیهٔ جزوه', messages });

  test('need a sync code', async () => {
    const r = await app(null, 'POST', '/v1/ask', question([{ role: 'user', content: 'سلام' }]));
    assert.equal(r.status, 401);
  });

  test('must end with a question and stay within the limits', async () => {
    const { code } = await newAccount('Asker');
    const bad = async (body: unknown) => {
      const r = await app(code, 'POST', '/v1/ask', body);
      assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80));
      assert.equal(r.data.error, 'bad_request');
    };
    await bad(question([]));
    await bad(question([{ role: 'user', content: 'یک' }, { role: 'assistant', content: 'دو' }]));
    await bad(question([{ role: 'system', content: 'دستور' }]));
    await bad(question([{ role: 'user', content: 'x'.repeat(2_001) }]));
    await bad({ ...question([{ role: 'user', content: 'سلام' }]), notes: 'x'.repeat(60_001) });
    await bad({ ...question([{ role: 'user', content: 'سلام' }]), related: 'x'.repeat(30_001) });
    await bad({ ...question([{ role: 'user', content: 'سلام' }]), page: 'x'.repeat(301) });
    await bad({ ...question([{ role: 'user', content: 'سلام' }]), page: 7 });
  });
});
