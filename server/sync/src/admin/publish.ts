/**
 * Publishing: the panel (or the importer) compiles a course draft into a snapshot with
 * packages/content-core and sends it here. The server checks it, stores it in R2 as a new,
 * immutable version and lists it in course_version; phones see it at their next sync.
 */
import { catalogEntryOf, contentHashOf, SNAPSHOT_FORMAT, type CourseSnapshot } from '../../../../packages/content-core/src/snapshot';
import { CATALOG_SCHEMA_VERSION } from '../../../../packages/content-core/src/types';
import type { Ctx } from '../auth';
import { snapshotKey } from '../content';
import { bad, HttpError, int, isObject, json, obj, optStr, readJson, SHA256_RE, slug, str } from '../http';

import { missingBlobs } from './draft';

const MAX_SNAPSHOT_BYTES = 8_000_000;

interface VersionRow {
  version: number;
  content_hash: string;
  schema_version: number;
  entry: string;
  snapshot_bytes: number;
  note: string | null;
  published_at: number;
}

async function latestVersion(db: D1Database, courseId: string): Promise<{ version: number; content_hash: string } | null> {
  return db
    .prepare('SELECT version, content_hash FROM course_version WHERE course_id = ?1 ORDER BY version DESC LIMIT 1')
    .bind(courseId)
    .first();
}

/** GET /admin/v1/courses/:course/versions → every published version, newest first. */
export async function listVersionsRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const { results } = await ctx.env.DB.prepare(
    'SELECT version, content_hash, schema_version, entry, snapshot_bytes, note, published_at FROM course_version WHERE course_id = ?1 ORDER BY version DESC',
  )
    .bind(courseId)
    .all<VersionRow>();
  return json({
    versions: results.map((r) => ({
      version: r.version,
      contentHash: r.content_hash,
      schemaVersion: r.schema_version,
      entry: JSON.parse(r.entry),
      snapshotBytes: r.snapshot_bytes,
      note: r.note,
      publishedAt: r.published_at,
    })),
  });
}

/** GET /admin/v1/courses/:course/versions/:version → the published snapshot. */
export async function getVersionRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const version = int(Number(p.version), 'version', 1);
  const object = await ctx.env.CONTENT.get(snapshotKey(courseId, version));
  if (!object) throw new HttpError(404, 'version_not_found');
  return new Response(object.body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

/** POST /admin/v1/courses/:course/versions { snapshot, note? } → the new version. */
export async function publishRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const body = await readJson(ctx.request, MAX_SNAPSHOT_BYTES);
  const snapshot = readSnapshot(body.snapshot, courseId);
  const note = optStr(body.note, 'note', 1000);
  const db = ctx.env.DB;

  const course = await db.prepare('SELECT 1 FROM course WHERE id = ?1').bind(courseId).first();
  if (!course) throw new HttpError(404, 'course_not_found');
  const latest = await latestVersion(db, courseId);
  const expected = (latest?.version ?? 0) + 1;
  if (snapshot.version !== expected) throw new HttpError(409, 'version_conflict', { expected });
  if ((await contentHashOf(snapshot)) !== snapshot.contentHash) throw new HttpError(400, 'content_hash_mismatch');
  if (latest && latest.content_hash === snapshot.contentHash) throw new HttpError(409, 'unchanged');

  return json({ version: await store(ctx, snapshot, note) }, 201);
}

/** POST /admin/v1/courses/:course/versions/:version/republish { note? }: an older version again, as the newest. */
export async function republishRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const from = int(Number(p.version), 'version', 1);
  const body = await readJson(ctx.request, 10_000);
  const db = ctx.env.DB;
  const object = await ctx.env.CONTENT.get(snapshotKey(courseId, from));
  if (!object) throw new HttpError(404, 'version_not_found');
  const old = (await object.json()) as CourseSnapshot;
  const latest = await latestVersion(db, courseId);
  if (!latest) throw new HttpError(404, 'version_not_found');
  if (latest.content_hash === old.contentHash) throw new HttpError(409, 'unchanged');
  const snapshot: CourseSnapshot = { ...old, version: latest.version + 1, publishedAt: Date.now() };
  const note = optStr(body.note, 'note', 1000) ?? `Version ${from} again`;
  return json({ version: await store(ctx, snapshot, note) }, 201);
}

/** Checks the images and ids, then writes the file and lists the version. */
export async function store(ctx: Ctx, snapshot: CourseSnapshot, note: string | null) {
  const db = ctx.env.DB;
  const courseId = snapshot.courseId;

  const missing = await missingBlobs(ctx.env.CONTENT, Object.values(snapshot.images));
  if (missing.length) throw new HttpError(409, 'blob_missing', { sha256: missing.slice(0, 50) });

  const items = [
    { kind: 'course', id: courseId },
    ...snapshot.chapters.map((c) => ({ kind: 'chapter', id: c.id })),
    ...snapshot.cards.map((c) => ({ kind: 'card', id: c.id })),
    ...snapshot.questions.map((q) => ({ kind: 'question', id: q.id })),
  ];
  const itemsJson = JSON.stringify(items);
  const elsewhere = await db
    .prepare(
      `SELECT p.id FROM published_item p JOIN json_each(?2) j
         ON p.kind = j.value ->> 'kind' AND p.id = j.value ->> 'id'
       WHERE p.course_id != ?1 LIMIT 50`,
    )
    .bind(courseId, itemsJson)
    .all<{ id: string }>();
  if (elsewhere.results.length) throw new HttpError(409, 'id_in_other_course', { ids: elsewhere.results.map((r) => r.id) });

  const key = snapshotKey(courseId, snapshot.version);
  const text = JSON.stringify(snapshot);
  const bytes = new TextEncoder().encode(text).byteLength;
  const entry = catalogEntryOf(snapshot, bytes);

  // The row claims the version number first (its primary key), so two publications at once
  // can never both write the same file. Phones never see the row before the file exists for long.
  try {
    await db
      .prepare(
        `INSERT INTO course_version (course_id, version, content_hash, schema_version, entry, snapshot_bytes, note, published_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
      )
      .bind(courseId, snapshot.version, snapshot.contentHash, snapshot.schemaVersion, JSON.stringify(entry), bytes, note, snapshot.publishedAt)
      .run();
  } catch {
    throw new HttpError(409, 'version_conflict', { expected: snapshot.version + 1 });
  }
  try {
    await ctx.env.CONTENT.put(key, text, { httpMetadata: { contentType: 'application/json; charset=utf-8' } });
  } catch (e) {
    await db.prepare('DELETE FROM course_version WHERE course_id = ?1 AND version = ?2').bind(courseId, snapshot.version).run();
    throw e;
  }
  await db
    .prepare(
      `INSERT INTO published_item (kind, id, course_id, first_version)
       SELECT j.value ->> 'kind', j.value ->> 'id', ?1, ?3 FROM json_each(?2) j WHERE true
       ON CONFLICT DO NOTHING`,
    )
    .bind(courseId, itemsJson, snapshot.version)
    .run();
  return { version: snapshot.version, contentHash: snapshot.contentHash, publishedAt: snapshot.publishedAt, entry, snapshotBytes: bytes, note };
}

/** Shape checks only: the content itself was compiled and checked by content-core before it was sent. */
function readSnapshot(v: unknown, courseId: string): CourseSnapshot {
  const s = obj(v, 'snapshot');
  if (s.format !== SNAPSHOT_FORMAT) throw bad('snapshot.format');
  if (s.schemaVersion !== CATALOG_SCHEMA_VERSION) throw new HttpError(400, 'schema_version', { expected: CATALOG_SCHEMA_VERSION });
  if (s.courseId !== courseId) throw bad('snapshot.courseId');
  int(s.version, 'snapshot.version', 1);
  int(s.publishedAt, 'snapshot.publishedAt', 1);
  str(s.contentHash, 'snapshot.contentHash', 64);
  const course = obj(s.course, 'snapshot.course');
  if (course.id !== courseId) throw bad('snapshot.course.id');
  for (const field of ['chapters', 'cards', 'questions'] as const) {
    if (!Array.isArray(s[field]) || !s[field].every((x) => isObject(x) && typeof x.id === 'string')) throw bad(`snapshot.${field}`);
  }
  if (!(s.chapters as { id: string }[]).every((c) => c.id.startsWith(`${courseId}.`))) throw bad('snapshot.chapters');
  obj(s.figures, 'snapshot.figures');
  for (const image of Object.values(obj(s.images, 'snapshot.images'))) {
    const i = obj(image, 'snapshot.images');
    if (typeof i.sha256 !== 'string' || !SHA256_RE.test(i.sha256)) throw bad('snapshot.images.sha256');
    int(i.bytes, 'snapshot.images.bytes', 1);
  }
  return s as unknown as CourseSnapshot;
}
