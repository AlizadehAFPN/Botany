"use server";

/**
 * Everything the panel changes goes through these Server Actions. Each one checks the
 * session first (proxy.ts alone is not enough: actions are POSTs to any page), calls the
 * Worker, and refreshes the pages so they show the new state.
 */
import { buildSnapshot } from "@core/publish";
import type { Problem } from "@core/compile";
import type { Removed } from "@core/guard";
import { redirect } from "next/navigation";

import type { ActionResult } from "./action-result";
import { ApiError, api, type CourseFields } from "./server/api";
import { attempt } from "./server/attempt";
import { requireAdmin } from "./server/session";

export type { ActionResult };

/** Ids the server accepts (its SLUG_RE); courses imported from files may use any of these. */
const COURSE_ID = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,63}$/u;
/** New courses made in the panel: plain lowercase, so the id reads well everywhere. */
const NEW_COURSE_ID = /^[a-z0-9][a-z0-9-]{1,63}$/;
const ACCOUNT_ID = /^[0-9a-f]{64}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const orNull = (v: string) => (v === "" ? null : v);

function checkCourseId(id: string) {
  if (!COURSE_ID.test(id)) throw new ApiError(400, "bad_request", { field: "id" });
}

function checkAccountId(id: string) {
  if (!ACCOUNT_ID.test(id)) throw new ApiError(404, "account_not_found", null);
}

// ── Courses ─────────────────────────────────────────────────────────────────

export async function createCourse(input: { id: string; title: string; kind: "course" | "book"; color: string }) {
  await requireAdmin();
  return attempt(async () => {
    const id = text(input.id, 64).toLowerCase();
    if (!NEW_COURSE_ID.test(id)) throw new ApiError(400, "bad_request", { field: "id" });
    const title = text(input.title, 300);
    if (!title) throw new ApiError(400, "bad_request", { field: "title" });
    const color = COLOR.test(input.color) ? input.color : null;
    const course = await api.createCourse({ id, title, kind: input.kind === "book" ? "book" : "course", color });
    return { id: course.id };
  });
}

export async function updateCourse(id: string, input: { title: string; subtitle: string; kind: "course" | "book"; source: string; color: string; description: string }) {
  await requireAdmin();
  return attempt(async () => {
    checkCourseId(id);
    const title = text(input.title, 300);
    if (!title) throw new ApiError(400, "bad_request", { field: "title" });
    const fields: CourseFields = {
      title,
      subtitle: orNull(text(input.subtitle, 500)),
      kind: input.kind === "book" ? "book" : "course",
      source: orNull(text(input.source, 500)),
      color: COLOR.test(input.color) ? input.color : null,
      description: orNull(text(input.description, 100_000)),
    };
    await api.updateCourse(id, fields);
    return null;
  });
}

export async function setCourseArchived(id: string, archived: boolean) {
  await requireAdmin();
  return attempt(async () => {
    checkCourseId(id);
    await api.updateCourse(id, { archived });
    return null;
  });
}

export async function deleteCourse(id: string) {
  await requireAdmin();
  const result = await attempt(async () => {
    checkCourseId(id);
    await api.deleteCourse(id);
    return null;
  });
  if (result.ok) redirect("/courses");
  return result;
}

export async function moveCourse(id: string, direction: -1 | 1) {
  await requireAdmin();
  return attempt(async () => {
    const ids = (await api.courses()).map((c) => c.id);
    const from = ids.indexOf(id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= ids.length) return null;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    await api.orderCourses(ids);
    return null;
  });
}

// ── Publishing ──────────────────────────────────────────────────────────────

export interface PublishPreview {
  /** The number the new version would get. */
  version: number;
  errors: Problem[];
  warnings: Problem[];
  /** Published before and gone now (archived): phones drop them, progress stays. */
  removed: Removed[];
  /** Same content as the latest version: nothing to publish. */
  unchanged: boolean;
  counts: { chapters: number; cards: number; questions: number; images: number } | null;
}

/** Compiles the draft exactly as publishing would (packages/content-core), without publishing. */
async function compile(id: string) {
  const [detail, versions] = await Promise.all([api.course(id), api.versions(id)]);
  const latest = versions[0] ?? null;
  const previous = latest ? await api.version(id, latest.version) : null;
  const version = (latest?.version ?? 0) + 1;
  const built = await buildSnapshot(detail.draft, { version, publishedAt: Date.now(), previous });
  // Compiles fine, but would show an empty course in everyone's course list.
  if (built.snapshot && built.snapshot.chapters.length === 0) {
    built.problems.error(detail.draft.course.title, "درس هیچ سرفصلی ندارد؛ اول دست‌کم یک سرفصل بنویس.");
    built.snapshot = null;
  }
  return { built, latest, version };
}

export async function previewPublish(id: string) {
  await requireAdmin();
  return attempt<PublishPreview>(async () => {
    checkCourseId(id);
    const { built, latest, version } = await compile(id);
    const s = built.snapshot;
    return {
      version,
      errors: built.problems.errors,
      warnings: built.problems.warnings,
      removed: built.removed,
      unchanged: !!s && !!latest && s.contentHash === latest.contentHash,
      counts: s ? { chapters: s.chapters.length, cards: s.cards.length, questions: s.questions.length, images: Object.keys(s.images).length } : null,
    };
  });
}

/** Publishes the draft as `expectedVersion`; refuses if someone published in between or there are errors. */
export async function publishCourse(id: string, expectedVersion: number, note: string) {
  await requireAdmin();
  return attempt(async () => {
    checkCourseId(id);
    const { built, version } = await compile(id);
    if (version !== expectedVersion) throw new ApiError(409, "version_conflict", null);
    if (!built.snapshot) throw new ApiError(400, "not_publishable", null);
    const result = await api.publish(id, built.snapshot, orNull(text(note, 1000)));
    return { version: result.version.version };
  });
}

/** Publishes an older version again, as the newest. */
export async function republishVersion(id: string, version: number) {
  await requireAdmin();
  return attempt(async () => {
    checkCourseId(id);
    if (!Number.isInteger(version) || version < 1) throw new ApiError(404, "version_not_found", null);
    const result = await api.republish(id, version, `برگشت به نسخهٔ ${version.toLocaleString("fa-IR")}`);
    return { version: result.version.version };
  });
}

// ── People ──────────────────────────────────────────────────────────────────

/** A new sync code for someone. The code is returned only now; the server keeps only its hash. */
export async function createInvite(label: string, courses: string[]) {
  await requireAdmin();
  return attempt(async () => {
    const name = text(label, 100);
    if (!name) throw new ApiError(400, "bad_request", { field: "label" });
    const ids = courses.filter((c) => COURSE_ID.test(c)).slice(0, 100);
    const { code, account } = await api.createAccount(name, ids);
    return { code, id: account.id };
  });
}

export async function renameAccount(id: string, label: string) {
  await requireAdmin();
  return attempt(async () => {
    checkAccountId(id);
    await api.updateAccount(id, { label: orNull(text(label, 100)) });
    return null;
  });
}

export async function setAccountDisabled(id: string, disabled: boolean) {
  await requireAdmin();
  return attempt(async () => {
    checkAccountId(id);
    await api.updateAccount(id, { disabled });
    return null;
  });
}

export async function setAccountEditor(id: string, editor: boolean) {
  await requireAdmin();
  return attempt(async () => {
    checkAccountId(id);
    await api.updateAccount(id, { editor });
    return null;
  });
}

export async function setEnrollment(id: string, course: string, enrolled: boolean) {
  await requireAdmin();
  return attempt(async () => {
    checkAccountId(id);
    checkCourseId(course);
    await (enrolled ? api.enroll(id, course) : api.unenroll(id, course));
    return null;
  });
}
