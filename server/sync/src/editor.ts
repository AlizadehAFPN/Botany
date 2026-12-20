/**
 * Editing from the app, for codes the admin panel allowed to (`account.editor`): for now, a
 * flashcard's question.
 *
 * An edit is written into the course draft and published at once as a new version that is the
 * latest version with only that card changed, so every phone gets it at its next sync. Anything
 * else waiting unpublished in the draft stays unpublished, and stays marked as edited in the panel.
 */
import {
  compileQuestion,
  MAX_QUESTION_TEXT,
  questionMarkdown,
  sameRichText,
  sourceWithQuestionText,
  withQuestionText,
} from '../../../packages/content-core/src/question';
import { contentHashOf, type CourseSnapshot } from '../../../packages/content-core/src/snapshot';
import { snapshotWithCardFront } from '../../../packages/content-core/src/snapshotEdit';

import { store } from './admin/publish';
import type { Ctx } from './auth';
import { snapshotKey } from './content';
import { HttpError, itemId, json, readJson, str } from './http';

/** Whether this account may edit content from the app. */
export async function isEditor(db: D1Database, account: string): Promise<boolean> {
  const row = await db.prepare('SELECT editor FROM account WHERE id = ?1').bind(account).first<{ editor: number }>();
  return !!row?.editor;
}

/**
 * POST /v1/cards/:id/question { text, previous } → { card: { id, front }, base, version }.
 *
 * `text` is the new question as Markdown, without the pictures (they stay where they are);
 * `previous` is the text the phone showed (content-core `questionMarkdown`), so an edit made on
 * an outdated question is refused (409 `card_changed`) instead of overwriting a newer one.
 * `base` is the version the edit was made on and `version` the one published with it (null when
 * the text compiles to what the card already says). A phone that has `base` makes the same change
 * itself (`snapshotWithCardFront`); another one downloads `version`.
 */
export async function editQuestionRoute(ctx: Ctx, account: string, params: Record<string, string>): Promise<Response> {
  const db = ctx.env.DB;
  if (!(await isEditor(db, account))) throw new HttpError(403, 'not_editor');
  const id = itemId(params.id, 'id');
  const body = await readJson(ctx.request, 64_000);
  const text = str(body.text, 'text', MAX_QUESTION_TEXT * 2, 0);
  const previous = str(body.previous, 'previous', MAX_QUESTION_TEXT * 2, 0);

  const row = await db.prepare('SELECT course_id, front, updated_at FROM card WHERE id = ?1').bind(id).first<{ course_id: string; front: string; updated_at: number }>();
  if (!row) throw new HttpError(404, 'card_not_found');
  const courseId = row.course_id;
  const latest = await db
    .prepare('SELECT version, content_hash, published_at FROM course_version WHERE course_id = ?1 ORDER BY version DESC LIMIT 1')
    .bind(courseId)
    .first<{ version: number; content_hash: string; published_at: number }>();
  if (!latest) throw new HttpError(409, 'card_not_published');
  const object = await ctx.env.CONTENT.get(snapshotKey(courseId, latest.version));
  if (!object) throw new Error(`course ${courseId} v${latest.version} is listed but its file is missing`);
  const snapshot = await object.json<CourseSnapshot>();
  const card = snapshot.cards.find((c) => c.id === id);
  if (!card) throw new HttpError(409, 'card_not_published');

  const current = questionMarkdown(card.front);
  if (current === null) throw new HttpError(409, 'not_editable');
  if (current !== previous) throw new HttpError(409, 'card_changed');
  const compiled = compileQuestion(text);
  if (!compiled.ok) throw new HttpError(400, 'bad_text', { reason: compiled.error });
  const source = sourceWithQuestionText(row.front, text);
  if (source === null) throw new HttpError(409, 'not_editable');

  const front = withQuestionText(card.front, compiled.blocks);
  const base = { version: latest.version, contentHash: latest.content_hash };
  if (sameRichText(front, card.front)) return json({ card: { id, front: card.front }, base, version: null });

  const publishedAt = Math.max(Date.now(), latest.published_at + 1);
  const next = snapshotWithCardFront(snapshot, id, front, { version: latest.version + 1, publishedAt, contentHash: '' });
  next.contentHash = await contentHashOf(next);

  // The draft first: if publishing then fails, the edit waits in the draft, marked as unpublished.
  await keepDraftInStep(db, { courseId, cardId: id, source, cardChangedAt: row.updated_at, since: latest.published_at, publishedAt });
  const published = await store(ctx, next, `ویرایش سؤال کارت ${id} از داخل اپ`);
  return json({ card: { id, front }, base, version: { version: published.version, contentHash: published.contentHash, publishedAt } });
}

/**
 * Writes the card's new Markdown into the draft. The panel marks what changed after the latest
 * version (`updated_at > published_at`); after this publication that would hide the edits still
 * waiting, so those are moved just past it. The card itself counts as published, unless it had
 * other unpublished changes.
 */
async function keepDraftInStep(
  db: D1Database,
  e: { courseId: string; cardId: string; source: string; cardChangedAt: number; since: number; publishedAt: number },
): Promise<void> {
  const later = e.publishedAt + 1;
  await db.batch([
    db.prepare('UPDATE course SET updated_at = CASE WHEN updated_at > ?2 THEN ?3 ELSE ?4 END WHERE id = ?1').bind(e.courseId, e.since, later, e.publishedAt),
    db.prepare('UPDATE chapter SET updated_at = ?3 WHERE course_id = ?1 AND updated_at > ?2').bind(e.courseId, e.since, later),
    db.prepare('UPDATE question SET updated_at = ?3 WHERE course_id = ?1 AND updated_at > ?2').bind(e.courseId, e.since, later),
    db.prepare('UPDATE card SET updated_at = ?3 WHERE course_id = ?1 AND updated_at > ?2 AND id != ?4').bind(e.courseId, e.since, later, e.cardId),
    db
      .prepare('UPDATE card SET front = ?2, updated_at = ?3 WHERE id = ?1')
      .bind(e.cardId, e.source, e.cardChangedAt > e.since ? later : e.publishedAt),
  ]);
}
