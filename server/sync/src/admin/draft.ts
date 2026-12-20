/**
 * Courses being written: reading a whole course draft, editing it one row at a time from the
 * admin panel, and replacing it whole (the importer). The shapes are DraftCourse and friends in
 * packages/content-core/src/draft.ts.
 *
 * Anything that was ever published (published_item) can be archived but not deleted, and a
 * card or question never moves to another course: progress on phones is stored against these ids.
 */
import type {
  DraftCard,
  DraftChapter,
  DraftCourse,
  DraftCourseRow,
  DraftFigure,
  DraftImage,
  DraftQuestion,
  QuestionType,
} from '../../../../packages/content-core/src/draft';
import type { Ctx } from '../auth';
import { imageKey } from '../content';
import {
  assetKey,
  bad,
  bool,
  HttpError,
  int,
  itemId,
  json,
  list,
  newItemId,
  num,
  obj,
  oneOf,
  optStr,
  readJson,
  SHA256_RE,
  slug,
  str,
  strings,
} from '../http';

const MAX_MARKDOWN = 100_000;
/** A bound value may be at most 2 MB in D1, so rows are inserted in JSON chunks of about 1 MB. */
const CHUNK_BYTES = 1_000_000;
const MAX_DRAFT_BYTES = 8_000_000;
const KINDS = ['course', 'book'] as const;
const BOOK_KINDS = ['jozve', 'book', 'glossary'] as const;
const QUESTION_TYPES = ['choice', 'truefalse', 'open'] as const;

// ── Rows ↔ draft shapes ──────────────────────────────────────────────────────

interface CourseDb {
  id: string;
  title: string;
  subtitle: string | null;
  kind: 'course' | 'book';
  source: string | null;
  color: string | null;
  description: string | null;
  asset_dir: string;
  position: number;
  parts: string | null;
  archived: number;
  created_at: number;
  updated_at: number;
}

const toCourse = (r: CourseDb): DraftCourseRow => ({
  id: r.id,
  title: r.title,
  subtitle: r.subtitle,
  kind: r.kind,
  source: r.source,
  color: r.color,
  description: r.description,
  assetDir: r.asset_dir,
  position: r.position,
  parts: r.parts ? JSON.parse(r.parts) : null,
  archived: !!r.archived,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

interface ChapterDb {
  local_id: string;
  title: string;
  section: string | null;
  summary: string;
  asset_dir: string;
  position: number;
  archived: number;
  created_at: number;
  updated_at: number;
}

const toChapter = (r: ChapterDb): DraftChapter => ({
  localId: r.local_id,
  title: r.title,
  section: r.section,
  summary: r.summary,
  assetDir: r.asset_dir,
  position: r.position,
  archived: !!r.archived,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

interface CardDb {
  id: string;
  chapter_id: string;
  position: number;
  front: string;
  back: string;
  distractors: string | null;
  tags: string;
  quiz: number;
  archived: number;
  created_at: number;
  updated_at: number;
}

const toCard = (r: CardDb): DraftCard => ({
  id: r.id,
  chapterId: r.chapter_id,
  position: r.position,
  front: r.front,
  back: r.back,
  distractors: r.distractors ? JSON.parse(r.distractors) : null,
  tags: JSON.parse(r.tags),
  quiz: !!r.quiz,
  archived: !!r.archived,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

interface QuestionDb {
  id: string;
  chapter_id: string;
  position: number;
  type: QuestionType;
  prompt: string;
  explanation: string | null;
  options: string | null;
  answer: string;
  shuffle: number;
  tags: string;
  archived: number;
  created_at: number;
  updated_at: number;
}

const toQuestion = (r: QuestionDb): DraftQuestion => ({
  id: r.id,
  chapterId: r.chapter_id,
  position: r.position,
  type: r.type,
  prompt: r.prompt,
  explanation: r.explanation,
  options: r.options ? JSON.parse(r.options) : null,
  answer: JSON.parse(r.answer),
  shuffle: !!r.shuffle,
  tags: JSON.parse(r.tags),
  archived: !!r.archived,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

interface ImageDb {
  key: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
  content_type: string;
  created_at: number;
}

const toImage = (r: ImageDb): DraftImage => ({
  key: r.key,
  sha256: r.sha256,
  bytes: r.bytes,
  width: r.width,
  height: r.height,
  contentType: r.content_type,
  createdAt: r.created_at,
});

interface FigureDb {
  image_key: string;
  chapter_id: string;
  width: number;
  height: number;
  radius: number;
  labels: string;
  updated_at: number;
}

const toFigure = (r: FigureDb): DraftFigure => ({
  imageKey: r.image_key,
  chapterId: r.chapter_id,
  width: r.width,
  height: r.height,
  radius: r.radius,
  labels: JSON.parse(r.labels),
  updatedAt: r.updated_at,
});

// ── Reading ─────────────────────────────────────────────────────────────────

export async function loadCourseRow(db: D1Database, courseId: string): Promise<DraftCourseRow> {
  const row = await db.prepare('SELECT * FROM course WHERE id = ?1').bind(courseId).first<CourseDb>();
  if (!row) throw new HttpError(404, 'course_not_found');
  return toCourse(row);
}

/** The whole draft of a course, every row including archived ones. */
export async function loadDraft(db: D1Database, courseId: string): Promise<DraftCourse> {
  const [course, chapters, cards, questions, images, figures] = await db.batch([
    db.prepare('SELECT * FROM course WHERE id = ?1').bind(courseId),
    db.prepare('SELECT * FROM chapter WHERE course_id = ?1 ORDER BY position, local_id').bind(courseId),
    db.prepare('SELECT * FROM card WHERE course_id = ?1 ORDER BY chapter_id, position').bind(courseId),
    db.prepare('SELECT * FROM question WHERE course_id = ?1 ORDER BY chapter_id, position').bind(courseId),
    db.prepare('SELECT * FROM image WHERE course_id = ?1 ORDER BY key').bind(courseId),
    db.prepare('SELECT * FROM figure WHERE course_id = ?1 ORDER BY image_key').bind(courseId),
  ]);
  const row = course.results[0] as CourseDb | undefined;
  if (!row) throw new HttpError(404, 'course_not_found');
  return {
    course: toCourse(row),
    chapters: (chapters.results as unknown as ChapterDb[]).map(toChapter),
    cards: (cards.results as unknown as CardDb[]).map(toCard),
    questions: (questions.results as unknown as QuestionDb[]).map(toQuestion),
    images: (images.results as unknown as ImageDb[]).map(toImage),
    figures: (figures.results as unknown as FigureDb[]).map(toFigure),
  };
}

/** Ids in this course that have been published: course id, full chapter ids, card and question ids. */
async function publishedIds(db: D1Database, courseId: string): Promise<string[]> {
  const { results } = await db
    .prepare('SELECT id FROM published_item WHERE course_id = ?1')
    .bind(courseId)
    .all<{ id: string }>();
  return results.map((r) => r.id);
}

/** GET /admin/v1/courses/:course → { draft, published: [ids ever published] } */
export async function getDraftRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const [draft, published] = await Promise.all([loadDraft(ctx.env.DB, courseId), publishedIds(ctx.env.DB, courseId)]);
  return json({ draft, published });
}

// ── Courses ─────────────────────────────────────────────────────────────────

/** GET /admin/v1/courses → every course with its counts and latest version. */
export async function listCoursesRoute(ctx: Ctx): Promise<Response> {
  const { results } = await ctx.env.DB.prepare(
    `SELECT c.*,
       (SELECT COUNT(*) FROM chapter WHERE course_id = c.id AND archived = 0) AS chapters,
       (SELECT COUNT(*) FROM card WHERE course_id = c.id AND archived = 0) AS cards,
       (SELECT COUNT(*) FROM question WHERE course_id = c.id AND archived = 0) AS questions,
       (SELECT COUNT(*) FROM image WHERE course_id = c.id) AS images,
       (SELECT COUNT(*) FROM enrollment WHERE course_id = c.id) AS enrolled,
       v.version AS version, v.published_at AS published_at, v.content_hash AS content_hash
     FROM course c
     LEFT JOIN course_version v ON v.course_id = c.id
       AND v.version = (SELECT MAX(version) FROM course_version WHERE course_id = c.id)
     ORDER BY c.position, c.id`,
  ).all<
    CourseDb & {
      chapters: number;
      cards: number;
      questions: number;
      images: number;
      enrolled: number;
      version: number | null;
      published_at: number | null;
      content_hash: string | null;
    }
  >();
  return json({
    courses: results.map((r) => ({
      ...toCourse(r),
      counts: { chapters: r.chapters, cards: r.cards, questions: r.questions, images: r.images, enrolled: r.enrolled },
      latest: r.version === null ? null : { version: r.version, publishedAt: r.published_at, contentHash: r.content_hash },
      /** Something was edited after the latest publication (or it was never published). */
      unpublishedChanges: r.version === null || r.updated_at > (r.published_at ?? 0),
    })),
  });
}

function readCourseFields(b: Record<string, unknown>, partial: boolean) {
  const has = (k: string) => !partial || k in b;
  return {
    ...(has('title') ? { title: str(b.title, 'title', 300) } : {}),
    ...(has('subtitle') ? { subtitle: optStr(b.subtitle, 'subtitle', 500) } : {}),
    ...(has('kind') ? { kind: b.kind === undefined ? 'course' : oneOf(b.kind, 'kind', KINDS) } : {}),
    ...(has('source') ? { source: optStr(b.source, 'source', 500) } : {}),
    ...(has('color') ? { color: readColor(b.color) } : {}),
    ...(has('description') ? { description: optStr(b.description, 'description', MAX_MARKDOWN) } : {}),
    ...(has('parts') ? { parts: readParts(b.parts) } : {}),
    ...(partial && 'archived' in b ? { archived: bool(b.archived, 'archived') ? 1 : 0 } : {}),
  };
}

function readColor(v: unknown): string | null {
  const color = optStr(v, 'color', 7);
  if (color !== null && !/^#[0-9a-fA-F]{6}$/.test(color)) throw bad('color');
  return color;
}

function readParts(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const parts = list(v, 'parts', 200).map((p) => {
    const part = obj(p, 'parts');
    const title = str(part.title, 'parts.title', 300);
    const chapters = list(part.chapters, 'parts.chapters', 500).map((c) => slug(c, 'parts.chapters'));
    return part.book === undefined || part.book === null ? { title, chapters } : { title, chapters, book: readBook(part.book) };
  });
  return parts.length ? JSON.stringify(parts) : null;
}

/** The source a part comes from (see bookSchema in content-core); unset fields are left out. */
function readBook(v: unknown): Record<string, string> {
  const b = obj(v, 'parts.book');
  const book: Record<string, string> = {
    id: slug(b.id, 'parts.book.id'),
    kind: oneOf(b.kind, 'parts.book.kind', BOOK_KINDS),
    title: str(b.title, 'parts.book.title', 300),
  };
  for (const field of ['subtitle', 'author', 'color'] as const) {
    const value = optStr(b[field], `parts.book.${field}`, 300);
    if (value) book[field] = value;
  }
  return book;
}

/** POST /admin/v1/courses { id, title, … } → the new course. */
export async function createCourseRoute(ctx: Ctx): Promise<Response> {
  const b = await readJson(ctx.request, 200_000);
  const id = slug(b.id, 'id');
  const fields = readCourseFields(b, false);
  const assetDir = b.assetDir === undefined ? `courses/${id}` : assetKey(b.assetDir, 'assetDir');
  const now = Date.now();
  const db = ctx.env.DB;
  const taken = await db
    .prepare("SELECT 1 FROM course WHERE id = ?1 UNION SELECT 1 FROM published_item WHERE kind = 'course' AND id = ?1")
    .bind(id)
    .first();
  if (taken) throw new HttpError(409, 'id_taken');
  await db
    .prepare(
      `INSERT INTO course (id, title, subtitle, kind, source, color, description, asset_dir, position, parts, archived, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, (SELECT COALESCE(MAX(position), -1) + 1 FROM course), ?9, 0, ?10, ?10)`,
    )
    .bind(id, fields.title, fields.subtitle, fields.kind, fields.source, fields.color, fields.description, assetDir, fields.parts, now)
    .run();
  return json({ course: await loadCourseRow(db, id) }, 201);
}

/** PATCH /admin/v1/courses/:course { title?, …, archived? } */
export async function updateCourseRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const fields = readCourseFields(await readJson(ctx.request, 200_000), true);
  const entries = Object.entries(fields);
  if (entries.length) {
    const sets = entries.map(([k], i) => `${k} = ?${i + 3}`).join(', ');
    const result = await ctx.env.DB.prepare(`UPDATE course SET ${sets}, updated_at = ?2 WHERE id = ?1`)
      .bind(courseId, Date.now(), ...entries.map(([, v]) => v))
      .run();
    if (!result.meta.changes) throw new HttpError(404, 'course_not_found');
  }
  return json({ course: await loadCourseRow(ctx.env.DB, courseId) });
}

/** DELETE /admin/v1/courses/:course: only a course that was never published (archive the others). */
export async function deleteCourseRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const db = ctx.env.DB;
  const published = await db.prepare('SELECT 1 FROM published_item WHERE course_id = ?1 LIMIT 1').bind(courseId).first();
  if (published) throw new HttpError(409, 'published');
  // The images' bytes stay in R2: they are shared by fingerprint and cost almost nothing.
  const result = await db.prepare('DELETE FROM course WHERE id = ?1').bind(courseId).run();
  if (!result.meta.changes) throw new HttpError(404, 'course_not_found');
  return json({ ok: true });
}

/** POST /admin/v1/courses/order { ids: [course id] }: library order. */
export async function orderCoursesRoute(ctx: Ctx): Promise<Response> {
  const ids = list((await readJson(ctx.request, 50_000)).ids, 'ids', 1000).map((id) => slug(id, 'ids'));
  await ctx.env.DB.prepare(
    `UPDATE course SET position = (SELECT j.key FROM json_each(?1) j WHERE j.value = course.id)
     WHERE id IN (SELECT value FROM json_each(?1))`,
  )
    .bind(JSON.stringify(ids))
    .run();
  return json({ ok: true });
}

/** Marks the course as changed, for "unpublished changes". */
const touchCourse = (db: D1Database, courseId: string, now: number) =>
  db.prepare('UPDATE course SET updated_at = ?2 WHERE id = ?1').bind(courseId, now);

async function requireCourse(db: D1Database, courseId: string): Promise<{ asset_dir: string }> {
  const row = await db.prepare('SELECT asset_dir FROM course WHERE id = ?1').bind(courseId).first<{ asset_dir: string }>();
  if (!row) throw new HttpError(404, 'course_not_found');
  return row;
}

async function requireChapter(db: D1Database, courseId: string, localId: string): Promise<void> {
  const row = await db.prepare('SELECT 1 FROM chapter WHERE course_id = ?1 AND local_id = ?2').bind(courseId, localId).first();
  if (!row) throw new HttpError(404, 'chapter_not_found');
}

// ── Chapters ────────────────────────────────────────────────────────────────

/** POST /admin/v1/courses/:course/chapters { localId, title, section?, summary? } */
export async function createChapterRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const b = await readJson(ctx.request, 200_000);
  const localId = slug(b.localId, 'localId');
  const db = ctx.env.DB;
  const course = await requireCourse(db, courseId);
  const fullId = `${courseId}.${localId}`;
  const taken = await db
    .prepare(
      "SELECT 1 FROM chapter WHERE course_id = ?1 AND local_id = ?2 UNION SELECT 1 FROM published_item WHERE kind = 'chapter' AND id = ?3",
    )
    .bind(courseId, localId, fullId)
    .first();
  if (taken) throw new HttpError(409, 'id_taken');
  const assetDir = b.assetDir === undefined ? `${course.asset_dir}/${localId}` : assetKey(b.assetDir, 'assetDir');
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        `INSERT INTO chapter (course_id, local_id, title, section, summary, asset_dir, position, archived, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, (SELECT COALESCE(MAX(position), -1) + 1 FROM chapter WHERE course_id = ?1), 0, ?7, ?7)`,
      )
      .bind(
        courseId,
        localId,
        str(b.title, 'title', 300),
        optStr(b.section, 'section', 100),
        b.summary === undefined ? '' : str(b.summary, 'summary', MAX_MARKDOWN, 0),
        assetDir,
        now,
      ),
    touchCourse(db, courseId, now),
  ]);
  return json({ chapter: await loadChapter(db, courseId, localId) }, 201);
}

async function loadChapter(db: D1Database, courseId: string, localId: string): Promise<DraftChapter> {
  const row = await db
    .prepare('SELECT * FROM chapter WHERE course_id = ?1 AND local_id = ?2')
    .bind(courseId, localId)
    .first<ChapterDb>();
  if (!row) throw new HttpError(404, 'chapter_not_found');
  return toChapter(row);
}

/** PATCH /admin/v1/courses/:course/chapters/:chapter { title?, section?, summary?, archived? } */
export async function updateChapterRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const localId = slug(p.chapter, 'chapter');
  const b = await readJson(ctx.request, MAX_MARKDOWN * 4 + 10_000);
  const fields: Record<string, unknown> = {
    ...('title' in b ? { title: str(b.title, 'title', 300) } : {}),
    ...('section' in b ? { section: optStr(b.section, 'section', 100) } : {}),
    ...('summary' in b ? { summary: str(b.summary, 'summary', MAX_MARKDOWN, 0) } : {}),
    ...('archived' in b ? { archived: bool(b.archived, 'archived') ? 1 : 0 } : {}),
  };
  await updateRow(ctx.env.DB, courseId, 'chapter', 'course_id = ?1 AND local_id = ?2', [courseId, localId], fields, 'chapter_not_found');
  return json({ chapter: await loadChapter(ctx.env.DB, courseId, localId) });
}

/** DELETE /admin/v1/courses/:course/chapters/:chapter: only if nothing in it was ever published. */
export async function deleteChapterRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const localId = slug(p.chapter, 'chapter');
  const db = ctx.env.DB;
  const published = await db
    .prepare(
      `SELECT 1 FROM published_item WHERE (kind = 'chapter' AND id = ?3)
         OR (kind = 'card' AND id IN (SELECT id FROM card WHERE course_id = ?1 AND chapter_id = ?2))
         OR (kind = 'question' AND id IN (SELECT id FROM question WHERE course_id = ?1 AND chapter_id = ?2))
       LIMIT 1`,
    )
    .bind(courseId, localId, `${courseId}.${localId}`)
    .first();
  if (published) throw new HttpError(409, 'published');
  const now = Date.now();
  const [result] = await db.batch([
    db.prepare('DELETE FROM chapter WHERE course_id = ?1 AND local_id = ?2').bind(courseId, localId),
    db.prepare('DELETE FROM figure WHERE course_id = ?1 AND chapter_id = ?2').bind(courseId, localId),
    touchCourse(db, courseId, now),
  ]);
  if (!result.meta.changes) throw new HttpError(404, 'chapter_not_found');
  return json({ ok: true });
}

/** POST /admin/v1/courses/:course/chapters/order { ids: [local id] } */
export async function orderChaptersRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const ids = list((await readJson(ctx.request, 100_000)).ids, 'ids', 2000).map((id) => slug(id, 'ids'));
  const db = ctx.env.DB;
  await db.batch([
    db
      .prepare(
        `UPDATE chapter SET position = (SELECT j.key FROM json_each(?2) j WHERE j.value = chapter.local_id)
         WHERE course_id = ?1 AND local_id IN (SELECT value FROM json_each(?2))`,
      )
      .bind(courseId, JSON.stringify(ids)),
    touchCourse(db, courseId, Date.now()),
  ]);
  return json({ ok: true });
}

// ── Cards and questions ─────────────────────────────────────────────────────

type ItemKind = 'card' | 'question';

function readCardFields(b: Record<string, unknown>, partial: boolean): Record<string, unknown> {
  const has = (k: string) => !partial || k in b;
  const distractors = (v: unknown) => {
    const values = v === null || v === undefined ? [] : strings(v, 'distractors', 20, MAX_MARKDOWN);
    return values.length ? JSON.stringify(values) : null;
  };
  return {
    ...(has('front') ? { front: str(b.front, 'front', MAX_MARKDOWN) } : {}),
    ...(has('back') ? { back: str(b.back, 'back', MAX_MARKDOWN) } : {}),
    ...(has('distractors') ? { distractors: distractors(b.distractors) } : {}),
    ...(has('tags') ? { tags: JSON.stringify(b.tags === undefined ? [] : strings(b.tags, 'tags', 50, 100)) } : {}),
    ...(has('quiz') ? { quiz: b.quiz === undefined || bool(b.quiz, 'quiz') ? 1 : 0 } : {}),
    ...(partial && 'archived' in b ? { archived: bool(b.archived, 'archived') ? 1 : 0 } : {}),
  };
}

function readQuestionFields(b: Record<string, unknown>, partial: boolean): Record<string, unknown> {
  const has = (k: string) => !partial || k in b;
  const fields: Record<string, unknown> = {
    ...(has('type') ? { type: oneOf(b.type, 'type', QUESTION_TYPES) } : {}),
    ...(has('prompt') ? { prompt: str(b.prompt, 'prompt', MAX_MARKDOWN) } : {}),
    ...(has('explanation') ? { explanation: optStr(b.explanation, 'explanation', MAX_MARKDOWN) } : {}),
    ...(has('options') ? { options: b.options === null || b.options === undefined ? null : JSON.stringify(strings(b.options, 'options', 20, MAX_MARKDOWN)) } : {}),
    ...(has('answer') ? { answer: JSON.stringify(readAnswer(b.answer)) } : {}),
    ...(has('shuffle') ? { shuffle: b.shuffle === undefined || bool(b.shuffle, 'shuffle') ? 1 : 0 } : {}),
    ...(has('tags') ? { tags: JSON.stringify(b.tags === undefined ? [] : strings(b.tags, 'tags', 50, 100)) } : {}),
    ...(partial && 'archived' in b ? { archived: bool(b.archived, 'archived') ? 1 : 0 } : {}),
  };
  return fields;
}

/** The answer's shape is checked against the question type when the course is published. */
function readAnswer(v: unknown): number | number[] | boolean | string {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return str(v, 'answer', MAX_MARKDOWN);
  if (Array.isArray(v)) return list(v, 'answer', 20).map((n) => int(n, 'answer', 1));
  return int(v, 'answer', 1);
}

const ITEM = {
  card: { table: 'card', prefix: 'c', read: readCardFields, load: toCard },
  question: { table: 'question', prefix: 'q', read: readQuestionFields, load: toQuestion },
} as const;

async function loadItem(db: D1Database, kind: ItemKind, courseId: string, id: string): Promise<DraftCard | DraftQuestion> {
  const row = await db.prepare(`SELECT * FROM ${ITEM[kind].table} WHERE course_id = ?1 AND id = ?2`).bind(courseId, id).first();
  if (!row) throw new HttpError(404, `${kind}_not_found`);
  return kind === 'card' ? toCard(row as unknown as CardDb) : toQuestion(row as unknown as QuestionDb);
}

/** POST /admin/v1/courses/:course/(cards|questions) { chapterId, …fields } → appended to the chapter. */
export function createItemRoute(kind: ItemKind) {
  return async (ctx: Ctx, p: Record<string, string>): Promise<Response> => {
    const courseId = slug(p.course, 'course');
    const b = await readJson(ctx.request, MAX_MARKDOWN * 4 + 10_000);
    const chapterId = slug(b.chapterId, 'chapterId');
    const fields = ITEM[kind].read(b, false);
    const db = ctx.env.DB;
    await requireChapter(db, courseId, chapterId);
    const { table, prefix } = ITEM[kind];
    const now = Date.now();
    for (let attempt = 0; ; attempt++) {
      const id = newItemId(prefix);
      const taken = await db
        .prepare(`SELECT 1 FROM ${table} WHERE id = ?1 UNION SELECT 1 FROM published_item WHERE kind = ?2 AND id = ?1`)
        .bind(id, kind)
        .first();
      if (taken) {
        if (attempt > 5) throw new HttpError(500, 'no_free_id');
        continue;
      }
      const names = Object.keys(fields);
      await db.batch([
        db
          .prepare(
            `INSERT INTO ${table} (id, course_id, chapter_id, position, archived, created_at, updated_at, ${names.join(', ')})
             VALUES (?1, ?2, ?3, (SELECT COALESCE(MAX(position), -1) + 1 FROM ${table} WHERE course_id = ?2 AND chapter_id = ?3),
                     0, ?4, ?4, ${names.map((_, i) => `?${i + 5}`).join(', ')})`,
          )
          .bind(id, courseId, chapterId, now, ...Object.values(fields)),
        touchCourse(db, courseId, now),
      ]);
      return json({ [kind]: await loadItem(db, kind, courseId, id) }, 201);
    }
  };
}

/** PATCH /admin/v1/courses/:course/(cards|questions)/:id { …fields, chapterId? (moves it to the end of that chapter) } */
export function updateItemRoute(kind: ItemKind) {
  return async (ctx: Ctx, p: Record<string, string>): Promise<Response> => {
    const courseId = slug(p.course, 'course');
    const id = itemId(p.id, 'id');
    const b = await readJson(ctx.request, MAX_MARKDOWN * 4 + 10_000);
    const fields = ITEM[kind].read(b, true);
    const db = ctx.env.DB;
    const { table } = ITEM[kind];
    if ('chapterId' in b) {
      const chapterId = slug(b.chapterId, 'chapterId');
      await requireChapter(db, courseId, chapterId);
      const current = await db.prepare(`SELECT chapter_id FROM ${table} WHERE course_id = ?1 AND id = ?2`).bind(courseId, id).first<{ chapter_id: string }>();
      if (!current) throw new HttpError(404, `${kind}_not_found`);
      if (current.chapter_id !== chapterId) {
        const end = await db
          .prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS end FROM ${table} WHERE course_id = ?1 AND chapter_id = ?2`)
          .bind(courseId, chapterId)
          .first<{ end: number }>();
        fields.chapter_id = chapterId;
        fields.position = end?.end ?? 0;
      }
    }
    await updateRow(db, courseId, table, 'course_id = ?1 AND id = ?2', [courseId, id], fields, `${kind}_not_found`);
    return json({ [kind]: await loadItem(db, kind, courseId, id) });
  };
}

/** DELETE /admin/v1/courses/:course/(cards|questions)/:id: only if never published (archive it otherwise). */
export function deleteItemRoute(kind: ItemKind) {
  return async (ctx: Ctx, p: Record<string, string>): Promise<Response> => {
    const courseId = slug(p.course, 'course');
    const id = itemId(p.id, 'id');
    const db = ctx.env.DB;
    const published = await db.prepare('SELECT 1 FROM published_item WHERE kind = ?1 AND id = ?2').bind(kind, id).first();
    if (published) throw new HttpError(409, 'published');
    const [result] = await db.batch([
      db.prepare(`DELETE FROM ${ITEM[kind].table} WHERE course_id = ?1 AND id = ?2`).bind(courseId, id),
      touchCourse(db, courseId, Date.now()),
    ]);
    if (!result.meta.changes) throw new HttpError(404, `${kind}_not_found`);
    return json({ ok: true });
  };
}

/** POST /admin/v1/courses/:course/(cards|questions)/order { chapterId, ids } */
export function orderItemsRoute(kind: ItemKind) {
  return async (ctx: Ctx, p: Record<string, string>): Promise<Response> => {
    const courseId = slug(p.course, 'course');
    const b = await readJson(ctx.request, 200_000);
    const chapterId = slug(b.chapterId, 'chapterId');
    const ids = list(b.ids, 'ids', 5000).map((id) => itemId(id, 'ids'));
    const db = ctx.env.DB;
    const { table } = ITEM[kind];
    await db.batch([
      db
        .prepare(
          `UPDATE ${table} SET position = (SELECT j.key FROM json_each(?3) j WHERE j.value = ${table}.id)
           WHERE course_id = ?1 AND chapter_id = ?2 AND id IN (SELECT value FROM json_each(?3))`,
        )
        .bind(courseId, chapterId, JSON.stringify(ids)),
      touchCourse(db, courseId, Date.now()),
    ]);
    return json({ ok: true });
  };
}

/** Updates the given columns of one row and marks the course changed. */
async function updateRow(
  db: D1Database,
  courseId: string,
  table: string,
  where: string,
  keys: unknown[],
  fields: Record<string, unknown>,
  notFound: string,
): Promise<void> {
  const entries = Object.entries(fields);
  const now = Date.now();
  const first = keys.length + 2;
  const sets = [...entries.map(([k], i) => `${k} = ?${first + i}`), `updated_at = ?${keys.length + 1}`].join(', ');
  const [result] = await db.batch([
    db.prepare(`UPDATE ${table} SET ${sets} WHERE ${where}`).bind(...keys, now, ...entries.map(([, v]) => v)),
    touchCourse(db, courseId, now),
  ]);
  if (!result.meta.changes) throw new HttpError(404, notFound);
}

// ── Images and figures ──────────────────────────────────────────────────────

/** PUT /admin/v1/blobs/:sha256 (body: the image bytes, Content-Type: its type): stores the bytes once. */
export async function putBlobRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const sha256 = p.sha256;
  if (!SHA256_RE.test(sha256)) throw bad('sha256');
  const contentType = ctx.request.headers.get('Content-Type') ?? '';
  if (!/^image\/(jpeg|png|webp|gif)$/.test(contentType)) throw bad('Content-Type');
  const declared = Number(ctx.request.headers.get('Content-Length') ?? '0');
  if (declared > 10_000_000) throw new HttpError(413, 'too_large');
  const existing = await ctx.env.CONTENT.head(imageKey(sha256));
  if (existing) {
    await ctx.request.body?.cancel();
    return json({ sha256, bytes: existing.size, stored: false });
  }
  const bytes = await ctx.request.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > 10_000_000) throw new HttpError(413, 'too_large');
  try {
    // R2 checks the SHA-256 itself and refuses the upload if the bytes do not match.
    await ctx.env.CONTENT.put(imageKey(sha256), bytes, { sha256, httpMetadata: { contentType } });
  } catch (e) {
    console.error('image upload refused', e instanceof Error ? e.message : e);
    throw new HttpError(400, 'sha256_mismatch');
  }
  return json({ sha256, bytes: bytes.byteLength, stored: true }, 201);
}

function readImage(v: unknown): Omit<DraftImage, 'createdAt'> {
  const b = obj(v, 'image');
  const sha256 = str(b.sha256, 'sha256', 64);
  if (!SHA256_RE.test(sha256)) throw bad('sha256');
  return {
    key: assetKey(b.key, 'key'),
    sha256,
    bytes: int(b.bytes, 'bytes', 1),
    width: int(b.width, 'width', 1),
    height: int(b.height, 'height', 1),
    contentType: oneOf(b.contentType, 'contentType', ['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  };
}

/** POST /admin/v1/courses/:course/images { key, sha256, bytes, width, height, contentType }: the bytes must be stored first. */
export async function putImageRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const image = readImage(await readJson(ctx.request, 10_000));
  const db = ctx.env.DB;
  await requireCourse(db, courseId);
  const stored = await ctx.env.CONTENT.head(imageKey(image.sha256));
  if (!stored || stored.size !== image.bytes) throw new HttpError(409, 'blob_missing');
  const owner = await db.prepare('SELECT course_id FROM image WHERE key = ?1').bind(image.key).first<{ course_id: string }>();
  if (owner && owner.course_id !== courseId) throw new HttpError(409, 'key_in_other_course');
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        `INSERT INTO image (key, course_id, sha256, bytes, width, height, content_type, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT (key) DO UPDATE SET sha256 = excluded.sha256, bytes = excluded.bytes, width = excluded.width,
           height = excluded.height, content_type = excluded.content_type`,
      )
      .bind(image.key, courseId, image.sha256, image.bytes, image.width, image.height, image.contentType, now),
    touchCourse(db, courseId, now),
  ]);
  return json({ image: { ...image, createdAt: now } }, 201);
}

/** DELETE /admin/v1/courses/:course/images?key=…: the course stops listing it (published versions keep theirs). */
export async function deleteImageRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const key = assetKey(ctx.url.searchParams.get('key'), 'key');
  const db = ctx.env.DB;
  const [result] = await db.batch([
    db.prepare('DELETE FROM image WHERE course_id = ?1 AND key = ?2').bind(courseId, key),
    db.prepare('DELETE FROM figure WHERE course_id = ?1 AND image_key = ?2').bind(courseId, key),
    touchCourse(db, courseId, Date.now()),
  ]);
  if (!result.meta.changes) throw new HttpError(404, 'image_not_found');
  return json({ ok: true });
}

function readFigure(v: unknown): Omit<DraftFigure, 'updatedAt'> {
  const b = obj(v, 'figure');
  return {
    imageKey: assetKey(b.imageKey, 'imageKey'),
    chapterId: slug(b.chapterId, 'chapterId'),
    width: int(b.width, 'width', 1),
    height: int(b.height, 'height', 1),
    radius: num(b.radius, 'radius'),
    labels: list(b.labels, 'labels', 500).map((l) => {
      const label = obj(l, 'labels');
      return { n: int(label.n, 'labels.n', 1), x: num(label.x, 'labels.x'), y: num(label.y, 'labels.y'), name: str(label.name, 'labels.name', 300) };
    }),
  };
}

/** PUT /admin/v1/courses/:course/figures { imageKey, chapterId, width, height, radius, labels } */
export async function putFigureRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const figure = readFigure(await readJson(ctx.request, 200_000));
  const db = ctx.env.DB;
  await requireChapter(db, courseId, figure.chapterId);
  const image = await db.prepare('SELECT 1 FROM image WHERE course_id = ?1 AND key = ?2').bind(courseId, figure.imageKey).first();
  if (!image) throw new HttpError(409, 'image_not_found');
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        `INSERT INTO figure (image_key, course_id, chapter_id, width, height, radius, labels, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT (image_key) DO UPDATE SET chapter_id = excluded.chapter_id, width = excluded.width,
           height = excluded.height, radius = excluded.radius, labels = excluded.labels, updated_at = excluded.updated_at`,
      )
      .bind(figure.imageKey, courseId, figure.chapterId, figure.width, figure.height, figure.radius, JSON.stringify(figure.labels), now),
    touchCourse(db, courseId, now),
  ]);
  return json({ figure: { ...figure, updatedAt: now } });
}

/** DELETE /admin/v1/courses/:course/figures?key=… */
export async function deleteFigureRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const key = assetKey(ctx.url.searchParams.get('key'), 'key');
  const db = ctx.env.DB;
  const [result] = await db.batch([
    db.prepare('DELETE FROM figure WHERE course_id = ?1 AND image_key = ?2').bind(courseId, key),
    touchCourse(db, courseId, Date.now()),
  ]);
  if (!result.meta.changes) throw new HttpError(404, 'figure_not_found');
  return json({ ok: true });
}

// ── Whole drafts (the importer) ─────────────────────────────────────────────

/**
 * PUT /admin/v1/courses/:course/draft (DraftCourse): replaces the course and everything in it.
 * Refused if it would drop anything already published, or if an image's bytes are not stored.
 */
export async function putDraftRoute(ctx: Ctx, p: Record<string, string>): Promise<Response> {
  const courseId = slug(p.course, 'course');
  const body = await readJson(ctx.request, MAX_DRAFT_BYTES);
  const draft = readDraft(body);
  if (draft.course.id !== courseId) throw bad('course.id');
  const db = ctx.env.DB;

  const kept = new Set<string>([
    courseId,
    ...draft.chapters.map((c) => `${courseId}.${c.localId}`),
    ...draft.cards.map((c) => c.id),
    ...draft.questions.map((q) => q.id),
  ]);
  const dropped = (await publishedIds(db, courseId)).filter((id) => !kept.has(id));
  if (dropped.length) throw new HttpError(409, 'would_drop_published', { ids: dropped.slice(0, 50) });

  const elsewhere = await db
    .prepare(
      `SELECT id FROM card WHERE course_id != ?1 AND id IN (SELECT value FROM json_each(?2))
       UNION SELECT id FROM question WHERE course_id != ?1 AND id IN (SELECT value FROM json_each(?3))
       UNION SELECT id FROM published_item WHERE kind IN ('card', 'question') AND course_id != ?1
         AND id IN (SELECT value FROM json_each(?2) UNION SELECT value FROM json_each(?3))
       UNION SELECT key FROM image WHERE course_id != ?1 AND key IN (SELECT value FROM json_each(?4))
       LIMIT 50`,
    )
    .bind(
      courseId,
      JSON.stringify(draft.cards.map((c) => c.id)),
      JSON.stringify(draft.questions.map((q) => q.id)),
      JSON.stringify(draft.images.map((i) => i.key)),
    )
    .all<{ id: string }>();
  if (elsewhere.results.length) throw new HttpError(409, 'id_in_other_course', { ids: elsewhere.results.map((r) => r.id) });

  const missing = await missingBlobs(ctx.env.CONTENT, draft.images);
  if (missing.length) throw new HttpError(409, 'blob_missing', { sha256: missing.slice(0, 50) });

  const c = draft.course;
  const insert = (sql: string, rows: unknown[]) => chunks(rows).map((chunk) => db.prepare(sql).bind(courseId, chunk));
  await db.batch([
    db.prepare('DELETE FROM figure WHERE course_id = ?1').bind(courseId),
    db.prepare('DELETE FROM image WHERE course_id = ?1').bind(courseId),
    db.prepare('DELETE FROM card WHERE course_id = ?1').bind(courseId),
    db.prepare('DELETE FROM question WHERE course_id = ?1').bind(courseId),
    db.prepare('DELETE FROM chapter WHERE course_id = ?1').bind(courseId),
    db
      .prepare(
        `INSERT INTO course (id, title, subtitle, kind, source, color, description, asset_dir, position, parts, archived, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
         ON CONFLICT (id) DO UPDATE SET title = excluded.title, subtitle = excluded.subtitle, kind = excluded.kind,
           source = excluded.source, color = excluded.color, description = excluded.description,
           asset_dir = excluded.asset_dir, position = excluded.position, parts = excluded.parts,
           archived = excluded.archived, updated_at = excluded.updated_at`,
      )
      .bind(
        c.id, c.title, c.subtitle, c.kind, c.source, c.color, c.description, c.assetDir, c.position,
        c.parts ? JSON.stringify(c.parts) : null, c.archived ? 1 : 0, c.createdAt, c.updatedAt,
      ),
    ...insert(
      `INSERT INTO chapter (course_id, local_id, title, section, summary, asset_dir, position, archived, created_at, updated_at)
       SELECT ?1, j.value ->> 'localId', j.value ->> 'title', j.value ->> 'section', j.value ->> 'summary',
              j.value ->> 'assetDir', j.value ->> 'position', j.value ->> 'archived', j.value ->> 'createdAt', j.value ->> 'updatedAt'
       FROM json_each(?2) j`,
      draft.chapters.map((ch) => ({ ...ch, archived: ch.archived ? 1 : 0 })),
    ),
    ...insert(
      `INSERT INTO card (id, course_id, chapter_id, position, front, back, distractors, tags, quiz, archived, created_at, updated_at)
       SELECT j.value ->> 'id', ?1, j.value ->> 'chapterId', j.value ->> 'position', j.value ->> 'front', j.value ->> 'back',
              j.value ->> 'distractors', j.value ->> 'tags', j.value ->> 'quiz', j.value ->> 'archived',
              j.value ->> 'createdAt', j.value ->> 'updatedAt'
       FROM json_each(?2) j`,
      draft.cards.map((card) => ({
        ...card,
        distractors: card.distractors && card.distractors.length ? JSON.stringify(card.distractors) : null,
        tags: JSON.stringify(card.tags),
        quiz: card.quiz ? 1 : 0,
        archived: card.archived ? 1 : 0,
      })),
    ),
    ...insert(
      `INSERT INTO question (id, course_id, chapter_id, position, type, prompt, explanation, options, answer, shuffle, tags,
                             archived, created_at, updated_at)
       SELECT j.value ->> 'id', ?1, j.value ->> 'chapterId', j.value ->> 'position', j.value ->> 'type', j.value ->> 'prompt',
              j.value ->> 'explanation', j.value ->> 'options', j.value ->> 'answer', j.value ->> 'shuffle', j.value ->> 'tags',
              j.value ->> 'archived', j.value ->> 'createdAt', j.value ->> 'updatedAt'
       FROM json_each(?2) j`,
      draft.questions.map((q) => ({
        ...q,
        options: q.options ? JSON.stringify(q.options) : null,
        answer: JSON.stringify(q.answer),
        shuffle: q.shuffle ? 1 : 0,
        tags: JSON.stringify(q.tags),
        archived: q.archived ? 1 : 0,
      })),
    ),
    ...insert(
      `INSERT INTO image (key, course_id, sha256, bytes, width, height, content_type, created_at)
       SELECT j.value ->> 'key', ?1, j.value ->> 'sha256', j.value ->> 'bytes', j.value ->> 'width', j.value ->> 'height',
              j.value ->> 'contentType', j.value ->> 'createdAt'
       FROM json_each(?2) j`,
      draft.images,
    ),
    ...insert(
      `INSERT INTO figure (image_key, course_id, chapter_id, width, height, radius, labels, updated_at)
       SELECT j.value ->> 'imageKey', ?1, j.value ->> 'chapterId', j.value ->> 'width', j.value ->> 'height',
              j.value ->> 'radius', j.value ->> 'labels', j.value ->> 'updatedAt'
       FROM json_each(?2) j`,
      draft.figures.map((f) => ({ ...f, labels: JSON.stringify(f.labels) })),
    ),
  ]);
  return json({
    ok: true,
    counts: {
      chapters: draft.chapters.length,
      cards: draft.cards.length,
      questions: draft.questions.length,
      images: draft.images.length,
      figures: draft.figures.length,
    },
  });
}

/** Rows as JSON arrays of about CHUNK_BYTES each (none for no rows). */
function chunks(rows: unknown[]): string[] {
  const out: string[] = [];
  let current: string[] = [];
  let size = 0;
  for (const row of rows) {
    const text = JSON.stringify(row);
    if (current.length && size + text.length > CHUNK_BYTES) {
      out.push(`[${current.join(',')}]`);
      current = [];
      size = 0;
    }
    current.push(text);
    size += text.length + 1;
  }
  if (current.length) out.push(`[${current.join(',')}]`);
  return out;
}

/** Image fingerprints whose bytes are not in the bucket. One listing per 1000 stored images. */
export async function missingBlobs(bucket: R2Bucket, images: { sha256: string }[]): Promise<string[]> {
  const wanted = new Set(images.map((i) => i.sha256));
  if (wanted.size === 0) return [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: 'img/', cursor, limit: 1000 });
    for (const o of page.objects) wanted.delete(o.key.slice('img/'.length));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor && wanted.size);
  return [...wanted];
}

function readDraft(body: Record<string, unknown>): DraftCourse {
  const c = obj(body.course, 'course');
  const time = (v: unknown, field: string) => int(v, field);
  const chapterIds = new Set<string>();
  const chapters: DraftChapter[] = list(body.chapters, 'chapters', 2000).map((v) => {
    const ch = obj(v, 'chapters');
    const localId = slug(ch.localId, 'chapter.localId');
    if (chapterIds.has(localId)) throw new HttpError(400, 'duplicate_id', { id: localId });
    chapterIds.add(localId);
    return {
      localId,
      title: str(ch.title, 'chapter.title', 300),
      section: optStr(ch.section, 'chapter.section', 100),
      summary: str(ch.summary, 'chapter.summary', MAX_MARKDOWN, 0),
      assetDir: assetKey(ch.assetDir, 'chapter.assetDir'),
      position: int(ch.position, 'chapter.position'),
      archived: bool(ch.archived, 'chapter.archived'),
      createdAt: time(ch.createdAt, 'chapter.createdAt'),
      updatedAt: time(ch.updatedAt, 'chapter.updatedAt'),
    };
  });
  const inChapter = (v: unknown, field: string) => {
    const id = slug(v, field);
    if (!chapterIds.has(id)) throw bad(field);
    return id;
  };
  const itemIds = new Set<string>();
  const unique = (id: string) => {
    if (itemIds.has(id)) throw new HttpError(400, 'duplicate_id', { id });
    itemIds.add(id);
    return id;
  };
  const cards: DraftCard[] = list(body.cards, 'cards', 20_000).map((v) => {
    const card = obj(v, 'cards');
    const fields = readCardFields(card, false);
    return {
      id: unique(itemId(card.id, 'card.id')),
      chapterId: inChapter(card.chapterId, 'card.chapterId'),
      position: int(card.position, 'card.position'),
      front: fields.front as string,
      back: fields.back as string,
      distractors: fields.distractors ? JSON.parse(fields.distractors as string) : null,
      tags: JSON.parse(fields.tags as string),
      quiz: fields.quiz === 1,
      archived: bool(card.archived, 'card.archived'),
      createdAt: time(card.createdAt, 'card.createdAt'),
      updatedAt: time(card.updatedAt, 'card.updatedAt'),
    };
  });
  const questions: DraftQuestion[] = list(body.questions, 'questions', 20_000).map((v) => {
    const q = obj(v, 'questions');
    const fields = readQuestionFields(q, false);
    return {
      id: unique(itemId(q.id, 'question.id')),
      chapterId: inChapter(q.chapterId, 'question.chapterId'),
      position: int(q.position, 'question.position'),
      type: fields.type as QuestionType,
      prompt: fields.prompt as string,
      explanation: fields.explanation as string | null,
      options: fields.options ? JSON.parse(fields.options as string) : null,
      answer: JSON.parse(fields.answer as string),
      shuffle: fields.shuffle === 1,
      tags: JSON.parse(fields.tags as string),
      archived: bool(q.archived, 'question.archived'),
      createdAt: time(q.createdAt, 'question.createdAt'),
      updatedAt: time(q.updatedAt, 'question.updatedAt'),
    };
  });
  const imageKeys = new Set<string>();
  const images: DraftImage[] = list(body.images, 'images', 10_000).map((v) => {
    const image = { ...readImage(v), createdAt: time(obj(v, 'images').createdAt, 'image.createdAt') };
    if (imageKeys.has(image.key)) throw new HttpError(400, 'duplicate_id', { id: image.key });
    imageKeys.add(image.key);
    return image;
  });
  const figures: DraftFigure[] = list(body.figures, 'figures', 5000).map((v) => {
    const figure = { ...readFigure(v), updatedAt: time(obj(v, 'figures').updatedAt, 'figure.updatedAt') };
    inChapter(figure.chapterId, 'figure.chapterId');
    if (!imageKeys.has(figure.imageKey)) throw bad('figure.imageKey');
    return figure;
  });
  const fields = readCourseFields(c, false);
  return {
    course: {
      id: slug(c.id, 'course.id'),
      title: fields.title as string,
      subtitle: fields.subtitle as string | null,
      kind: fields.kind as 'course' | 'book',
      source: fields.source as string | null,
      color: fields.color as string | null,
      description: fields.description as string | null,
      assetDir: assetKey(c.assetDir, 'course.assetDir'),
      position: int(c.position, 'course.position'),
      parts: fields.parts ? JSON.parse(fields.parts as string) : null,
      archived: bool(c.archived, 'course.archived'),
      createdAt: time(c.createdAt, 'course.createdAt'),
      updatedAt: time(c.updatedAt, 'course.updatedAt'),
    },
    chapters,
    cards,
    questions,
    images,
    figures,
  };
}

