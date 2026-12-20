/**
 * Editing a flashcard's question from the app (src/editor.ts) against a running Worker. Makes
 * its own course and accounts, so it can run again and again on the same database. Run it
 * against a local server only (see api.e2e.ts for starting one):
 *
 *   node --import tsx --test server/sync/test/editor.e2e.ts
 *
 * SYNC_TEST_URL picks another server; the admin token is read from server/sync/.dev.vars.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { before, describe, test } from 'node:test';

import type { DraftCourse } from '../../../packages/content-core/src/draft';
import { buildSnapshot } from '../../../packages/content-core/src/publish';
import { questionMarkdown } from '../../../packages/content-core/src/question';
import { contentHashOf, type CourseSnapshot } from '../../../packages/content-core/src/snapshot';
import { snapshotWithCardFront } from '../../../packages/content-core/src/snapshotEdit';
import { adminServer, call, type AdminServer } from '../../../scripts/content/server';

const URL = (process.env.SYNC_TEST_URL ?? 'http://127.0.0.1:8787').replace(/\/+$/, '');
const TOKEN_FILE = path.join(__dirname, '..', '.dev.vars');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PNG_SHA = createHash('sha256').update(PNG).digest('hex');

let admin: AdminServer;
const courseId = `e${Date.now().toString(36)}`;
const enc = encodeURIComponent;

/** An app call with a sync code. */
async function app(code: string, method: string, pathname: string, body?: unknown) {
  const response = await fetch(`${URL}${pathname}`, {
    method,
    headers: { Authorization: `Bearer ${code}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: (await response.json()) as any };
}

async function newAccount(label: string) {
  const { code, account } = await call<{ code: string; account: { id: string; editor: boolean } }>(admin, 'POST', '/admin/v1/accounts', {
    label,
    courses: [courseId],
  });
  assert.equal(account.editor, false, 'a new code may not edit');
  return { code, id: account.id };
}

async function draftOf() {
  return (await call<{ draft: DraftCourse }>(admin, 'GET', `/admin/v1/courses/${enc(courseId)}`)).draft;
}

async function versionFile(version: number) {
  return call<CourseSnapshot>(admin, 'GET', `/admin/v1/courses/${enc(courseId)}/versions/${version}`);
}

async function courseRow() {
  const { courses } = await call<{ courses: { id: string; unpublishedChanges: boolean; latest: { version: number; publishedAt: number } }[] }>(
    admin,
    'GET',
    '/admin/v1/courses',
  );
  return courses.find((c) => c.id === courseId)!;
}

async function publish() {
  const draft = await draftOf();
  const latest = (await courseRow()).latest;
  const previous = latest ? await versionFile(latest.version) : null;
  const built = await buildSnapshot(draft, { version: (latest?.version ?? 0) + 1, publishedAt: Date.now(), previous });
  assert.deepEqual(built.problems.errors, []);
  await call(admin, 'POST', `/admin/v1/courses/${enc(courseId)}/versions`, { snapshot: built.snapshot });
  return built.snapshot!;
}

/** What the phone sends: the new text, and the text it showed. */
function edit(code: string, card: CourseSnapshot['cards'][number], text: string, previous = questionMarkdown(card.front)) {
  return app(code, 'POST', `/v1/cards/${enc(card.id)}/question`, { text, previous });
}

let editor: { code: string; id: string };
let student: { code: string; id: string };
let v1: CourseSnapshot;
const card = (s: CourseSnapshot, front: string) => s.cards.find((c) => questionMarkdown(c.front) === front)!;

before(async () => {
  admin = adminServer(URL, TOKEN_FILE);
  const reachable = await fetch(`${URL}/v1/account`).catch(() => null);
  if (!reachable) throw new Error(`no server at ${URL}: start it first (see api.e2e.ts)`);

  await call(admin, 'POST', '/admin/v1/courses', { id: courseId, title: 'ویرایش از اپ' });
  await call(admin, 'POST', `/admin/v1/courses/${courseId}/chapters`, { localId: 'ch1', title: 'فصل یک' });
  await call(admin, 'PUT', `/admin/v1/blobs/${PNG_SHA}`, new Uint8Array(PNG), 'image/png');
  await call(admin, 'POST', `/admin/v1/courses/${courseId}/images`, {
    key: `courses/${courseId}/ch1/images/dot.png`,
    sha256: PNG_SHA,
    bytes: PNG.length,
    width: 1,
    height: 1,
    contentType: 'image/png',
  });
  for (const front of ['پرسش **یک**؟', '![نقطه](images/dot.png)\n\nاین چیست؟', 'پرسش سه؟']) {
    await call(admin, 'POST', `/admin/v1/courses/${courseId}/cards`, { chapterId: 'ch1', front, back: 'پاسخ' });
  }
  // As the server keeps it (what a phone downloads), not as built in memory.
  v1 = await versionFile((await publish()).version);
  editor = await newAccount('Editor');
  student = await newAccount('Student');
  await call(admin, 'PATCH', `/admin/v1/accounts/${editor.id}`, { editor: true });
});

describe('who may edit', () => {
  test('the app learns whether its code may edit', async () => {
    assert.deepEqual((await app(editor.code, 'GET', '/v1/account')).data, { ok: true, editor: true });
    assert.deepEqual((await app(student.code, 'GET', '/v1/account')).data, { ok: true, editor: false });
    const { accounts } = await call<{ accounts: { id: string; editor: boolean }[] }>(admin, 'GET', '/admin/v1/accounts');
    assert.equal(accounts.find((a) => a.id === editor.id)?.editor, true);
  });

  test('a code the panel did not allow cannot edit', async () => {
    const r = await edit(student.code, card(v1, 'پرسش سه؟'), 'دیگر');
    assert.equal(r.status, 403);
    assert.equal(r.data.error, 'not_editor');
  });
});

describe('editing a question', () => {
  test('text that cannot be a question is refused with the reason', async () => {
    const c = card(v1, 'پرسش سه؟');
    for (const [text, reason] of [
      ['  ', 'empty'],
      ['![x](images/dot.png) چه؟', 'image'],
      ['## تیتر', 'unsupported'],
    ]) {
      const r = await edit(editor.code, c, text);
      assert.equal(r.status, 400, text);
      assert.deepEqual(r.data, { error: 'bad_text', detail: { reason } }, text);
    }
  });

  test('an edit made on text the phone had wrong is refused', async () => {
    const r = await edit(editor.code, card(v1, 'پرسش سه؟'), 'تازه', 'متن دیگری');
    assert.equal(r.status, 409);
    assert.equal(r.data.error, 'card_changed');
    assert.equal((await app(editor.code, 'POST', '/v1/cards/c-nothere/question', { text: 'x', previous: 'y' })).data.error, 'card_not_found');
  });

  test('is published at once, with the picture kept and only that card changed', async () => {
    const c = card(v1, 'این چیست؟');
    const r = await edit(editor.code, c, 'این **بخش** از گیاه چیست؟');
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(r.data.base, { version: v1.version, contentHash: v1.contentHash });
    assert.equal(r.data.version.version, v1.version + 1);
    assert.equal(r.data.card.front[0].type, 'image', 'the picture stays first');
    assert.equal(questionMarkdown(r.data.card.front), 'این **بخش** از گیاه چیست؟');

    // The phone's copy, changed the way the app changes it, is byte for byte the new version.
    const v2 = await versionFile(r.data.version.version);
    assert.deepEqual(snapshotWithCardFront(v1, c.id, r.data.card.front, r.data.version), v2);
    assert.equal(await contentHashOf(v2), v2.contentHash);
    const { courses } = (await app(editor.code, 'GET', '/v1/catalog')).data;
    assert.equal(courses.find((x: { id: string }) => x.id === courseId).contentHash, v2.contentHash);

    // The draft says the same: the panel shows nothing waiting, and publishing it changes nothing.
    const draft = await draftOf();
    assert.equal(draft.cards.find((x) => x.id === c.id)!.front, '![نقطه](images/dot.png)\n\nاین **بخش** از گیاه چیست؟');
    assert.equal((await courseRow()).unpublishedChanges, false);
    const again = await buildSnapshot(draft, { version: v2.version + 1, publishedAt: Date.now(), previous: v2 });
    assert.equal(again.snapshot?.contentHash, v2.contentHash);
  });

  test('the same text again publishes nothing', async () => {
    const latest = await versionFile((await courseRow()).latest.version);
    const r = await edit(editor.code, card(latest, 'پرسش سه؟'), 'پرسش سه؟ ');
    assert.equal(r.status, 200);
    assert.equal(r.data.version, null);
    assert.equal((await courseRow()).latest.version, latest.version);
  });

  test('edits waiting in the panel stay unpublished and marked', async () => {
    const before = await versionFile((await courseRow()).latest.version);
    const other = card(before, 'پرسش سه؟');
    await call(admin, 'PATCH', `/admin/v1/courses/${courseId}/cards/${other.id}`, { back: 'پاسخ هنوز منتشرنشده' });
    const r = await edit(editor.code, card(before, 'پرسش **یک**؟'), 'پرسش **اول**؟');
    assert.equal(r.status, 200, JSON.stringify(r.data));

    const after = await versionFile(r.data.version.version);
    assert.deepEqual(after.cards.find((x) => x.id === other.id), before.cards.find((x) => x.id === other.id), 'the panel edit is not published');
    const row = await courseRow();
    assert.equal(row.unpublishedChanges, true);
    const waiting = (await draftOf()).cards.find((x) => x.id === other.id)!;
    assert.ok(waiting.updatedAt > row.latest.publishedAt, 'still marked as edited in the panel');
  });

  test('a card that was never published cannot be edited from the app', async () => {
    const { card: fresh } = await call<{ card: { id: string } }>(admin, 'POST', `/admin/v1/courses/${courseId}/cards`, {
      chapterId: 'ch1',
      front: 'تازه',
      back: 'پاسخ',
    });
    const r = await app(editor.code, 'POST', `/v1/cards/${fresh.id}/question`, { text: 'x', previous: 'تازه' });
    assert.equal(r.status, 409);
    assert.equal(r.data.error, 'card_not_published');
  });

  test('a code the panel stops allowing can no longer edit', async () => {
    await call(admin, 'PATCH', `/admin/v1/accounts/${editor.id}`, { editor: false });
    const latest = await versionFile((await courseRow()).latest.version);
    const r = await edit(editor.code, card(latest, 'پرسش سه؟'), 'دیگر');
    assert.equal(r.status, 403);
    await call(admin, 'PATCH', `/admin/v1/accounts/${editor.id}`, { editor: true });
  });
});
