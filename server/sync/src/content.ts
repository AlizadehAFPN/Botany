/**
 * What the app reads about courses: the list of published courses, which ones this account
 * studies, and the published files themselves (a course version and its images).
 *
 * Published files never change once written, so phones may keep them forever.
 */
import type { CatalogEntry, ListedCourse } from '../../../packages/content-core/src/snapshot';

import type { Ctx } from './auth';
import { HttpError, json, list, readJson, SHA256_RE, slug, SLUG_RE } from './http';

const IMMUTABLE = 'private, max-age=31536000, immutable';

/** R2 object key of a published course version. */
export const snapshotKey = (courseId: string, version: number) => `courses/${courseId}/v${version}.json`;
/** R2 object key of an image, by the SHA-256 of its bytes. */
export const imageKey = (sha256: string) => `img/${sha256}`;

/** Published courses this account may see, in library order, with its enrollments. */
export async function catalogRoute(ctx: Ctx, account: string): Promise<Response> {
  return json({ courses: await catalogFor(ctx.env.DB, account) });
}

async function catalogFor(db: D1Database, account: string): Promise<ListedCourse[]> {
  const { results } = await db
    .prepare(
      `SELECT c.archived, v.entry, v.content_hash, v.schema_version, e.course_id IS NOT NULL AS enrolled
       FROM course c
       JOIN course_version v ON v.course_id = c.id
        AND v.version = (SELECT MAX(version) FROM course_version WHERE course_id = c.id)
       LEFT JOIN enrollment e ON e.course_id = c.id AND e.account_id = ?1
       WHERE c.archived = 0 OR e.course_id IS NOT NULL
       ORDER BY c.position, c.id`,
    )
    .bind(account)
    .all<{ archived: number; entry: string; content_hash: string; schema_version: number; enrolled: number }>();
  return results.map((r) => ({
    ...(JSON.parse(r.entry) as CatalogEntry),
    contentHash: r.content_hash,
    schemaVersion: r.schema_version,
    enrolled: !!r.enrolled,
    archived: !!r.archived,
  }));
}

/**
 * `{ enroll: [course id], unenroll: [course id] }` → the account's courses after the change.
 * Only published courses that are still offered can be joined; unknown ids are ignored, so a
 * phone that queued a change offline can always send it.
 */
export async function enrollmentsRoute(ctx: Ctx, account: string): Promise<Response> {
  const body = await readJson(ctx.request, 20_000);
  const ids = (v: unknown, field: string) =>
    list(v, field, 200).filter((id): id is string => typeof id === 'string' && SLUG_RE.test(id));
  const enroll = ids(body.enroll, 'enroll');
  const unenroll = ids(body.unenroll, 'unenroll');
  const db = ctx.env.DB;
  const statements: D1PreparedStatement[] = [];
  if (enroll.length) {
    statements.push(
      db
        .prepare(
          `INSERT INTO enrollment (account_id, course_id, enrolled_at)
           SELECT ?1, c.id, ?3 FROM course c
           WHERE c.id IN (SELECT value FROM json_each(?2)) AND c.archived = 0
             AND EXISTS (SELECT 1 FROM course_version v WHERE v.course_id = c.id)
           ON CONFLICT DO NOTHING`,
        )
        .bind(account, JSON.stringify(enroll), Date.now()),
    );
  }
  if (unenroll.length) {
    statements.push(
      db
        .prepare('DELETE FROM enrollment WHERE account_id = ?1 AND course_id IN (SELECT value FROM json_each(?2))')
        .bind(account, JSON.stringify(unenroll)),
    );
  }
  if (statements.length) await db.batch(statements);
  return json({ courses: await catalogFor(db, account) });
}

/** GET /v1/courses/:course/versions/:version → the published file. */
export async function snapshotRoute(ctx: Ctx, params: Record<string, string>): Promise<Response> {
  const courseId = slug(params.course, 'course');
  const version = Number(params.version);
  if (!Number.isSafeInteger(version) || version < 1) throw new HttpError(404, 'not_found');
  const object = await ctx.env.CONTENT.get(snapshotKey(courseId, version));
  if (!object) throw new HttpError(404, 'not_found');
  return new Response(object.body, {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': IMMUTABLE, ETag: object.httpEtag },
  });
}

/** GET /v1/images/:sha256 → the image bytes. */
export async function imageRoute(ctx: Ctx, params: Record<string, string>): Promise<Response> {
  if (!SHA256_RE.test(params.sha256)) throw new HttpError(404, 'not_found');
  const object = await ctx.env.CONTENT.get(imageKey(params.sha256));
  if (!object) throw new HttpError(404, 'not_found');
  return new Response(object.body, {
    headers: {
      'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'Content-Length': String(object.size),
      'Cache-Control': IMMUTABLE,
      ETag: object.httpEtag,
    },
  });
}
