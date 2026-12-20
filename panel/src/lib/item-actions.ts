"use server";

/** Flashcards and questions. Ids are made by the server and never change: progress is stored against them. */
import { MAX_KEY_POINTS } from "@core/schema";

import type { ActionResult } from "./action-result";
import { ApiError, api, type ItemKind } from "./server/api";
import { attempt, badField, checkItemId, checkSlug, orNull, tagList, text } from "./server/attempt";
import { requireAdmin } from "./server/session";

const MARKDOWN = 100_000;

/** Required Markdown: trimmed, not empty. */
function markdown(v: unknown, field: string): string {
  if (typeof v === "string" && v.length > MARKDOWN) badField(field);
  const value = text(v, MARKDOWN);
  if (!value) badField(field);
  return value;
}

export interface CardInput {
  front: string;
  back: string;
  /** Wrong answers for the multiple-choice questions the app makes from cards; empty ones are dropped. */
  distractors: string[];
  tags: string[];
  quiz: boolean;
}

export async function saveCard(courseId: string, chapterId: string, id: string | null, input: CardInput): Promise<ActionResult<{ id: string }>> {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    checkSlug(chapterId, "chapter_not_found");
    const distractors = (Array.isArray(input.distractors) ? input.distractors : []).map((d) => text(d, MARKDOWN)).filter(Boolean);
    if (distractors.length > 20) badField("distractors");
    const fields = {
      front: markdown(input.front, "front"),
      back: markdown(input.back, "back"),
      distractors: distractors.length ? distractors : null,
      tags: tagList(input.tags),
      quiz: input.quiz !== false,
    };
    if (id === null) return { id: (await api.createCard(courseId, { chapterId, ...fields })).id };
    checkItemId(id);
    await api.updateCard(courseId, id, fields);
    return { id };
  });
}

export type QuestionInput =
  | { type: "choice"; prompt: string; explanation: string; tags: string[]; options: string[]; correct: number[]; shuffle: boolean }
  | { type: "truefalse"; prompt: string; explanation: string; tags: string[]; answer: boolean }
  /** `key`: the mark key, the points a full answer makes (none, or 2 to 12). */
  | { type: "open"; prompt: string; explanation: string; tags: string[]; answer: string; key: string[] };

export async function saveQuestion(courseId: string, chapterId: string, id: string | null, input: QuestionInput): Promise<ActionResult<{ id: string }>> {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    checkSlug(chapterId, "chapter_not_found");
    const base = {
      prompt: markdown(input.prompt, "prompt"),
      explanation: orNull(text(input.explanation, MARKDOWN)),
      tags: tagList(input.tags),
    };
    let fields;
    switch (input.type) {
      case "choice": {
        const options = (Array.isArray(input.options) ? input.options : []).map((o) => text(o, MARKDOWN));
        if (options.length < 2 || options.length > 20 || options.some((o) => !o)) badField("options");
        // 0-based in the panel, 1-based on the server (as in the content files).
        const correct = [...new Set((Array.isArray(input.correct) ? input.correct : []).filter((i) => Number.isInteger(i) && i >= 0 && i < options.length))].sort((a, b) => a - b);
        if (!correct.length) badField("answer");
        fields = { ...base, type: "choice" as const, options, answer: correct.length === 1 ? correct[0] + 1 : correct.map((i) => i + 1), shuffle: input.shuffle !== false };
        break;
      }
      case "truefalse":
        if (typeof input.answer !== "boolean") badField("answer");
        fields = { ...base, type: "truefalse" as const, options: null, answer: input.answer, shuffle: true };
        break;
      case "open": {
        // An open question's mark key travels in `options`, as in the content files' drafts.
        const key = (Array.isArray(input.key) ? input.key : []).map((p) => text(p, MARKDOWN)).filter(Boolean);
        if (key.length === 1 || key.length > MAX_KEY_POINTS) badField("key");
        fields = { ...base, type: "open" as const, options: key.length ? key : null, answer: markdown(input.answer, "answer"), shuffle: true };
        break;
      }
      default:
        badField("type");
    }
    if (id === null) return { id: (await api.createQuestion(courseId, { chapterId, ...fields })).id };
    checkItemId(id);
    await api.updateQuestion(courseId, id, fields);
    return { id };
  });
}

function checkKind(kind: unknown): asserts kind is ItemKind {
  if (kind !== "card" && kind !== "question") badField("kind");
}

/** Archived items leave the phones at the next publication; their progress stays. */
export async function setItemArchived(kind: ItemKind, courseId: string, id: string, archived: boolean) {
  await requireAdmin();
  return attempt(async () => {
    checkKind(kind);
    checkSlug(courseId, "course_not_found");
    checkItemId(id);
    await api.setItemArchived(kind, courseId, id, archived === true);
    return null;
  });
}

/** Only items that were never published; the server refuses the others (archive those). */
export async function deleteItem(kind: ItemKind, courseId: string, id: string) {
  await requireAdmin();
  return attempt(async () => {
    checkKind(kind);
    checkSlug(courseId, "course_not_found");
    checkItemId(id);
    await api.deleteItem(kind, courseId, id);
    return null;
  });
}

/** Moves an item past its neighbour among the chapter's active items (archived ones keep their places). */
export async function moveItem(kind: ItemKind, courseId: string, chapterId: string, id: string, direction: -1 | 1) {
  await requireAdmin();
  return attempt(async () => {
    checkKind(kind);
    checkSlug(courseId, "course_not_found");
    checkSlug(chapterId, "chapter_not_found");
    checkItemId(id);
    const { draft } = await api.course(courseId);
    const all = (kind === "card" ? draft.cards : draft.questions).filter((i) => i.chapterId === chapterId).sort((a, b) => a.position - b.position);
    const at = all.findIndex((i) => i.id === id);
    if (at < 0) throw new ApiError(404, `${kind}_not_found`, null);
    let to = at + direction;
    while (to >= 0 && to < all.length && all[to].archived) to += direction;
    if (to < 0 || to >= all.length) return null;
    const [item] = all.splice(at, 1);
    all.splice(to, 0, item);
    await api.orderItems(kind, courseId, chapterId, all.map((i) => i.id));
    return null;
  });
}

/** Moves an item to the end of another chapter of the same course. Its id and progress stay. */
export async function moveItemToChapter(kind: ItemKind, courseId: string, id: string, chapterId: string) {
  await requireAdmin();
  return attempt(async () => {
    checkKind(kind);
    checkSlug(courseId, "course_not_found");
    checkSlug(chapterId, "chapter_not_found");
    checkItemId(id);
    await api.moveItemToChapter(kind, courseId, id, chapterId);
    return null;
  });
}
