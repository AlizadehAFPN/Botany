import "server-only";

import type { DraftCard, DraftChapter, DraftFigure, DraftImage, DraftQuestion } from "@core/draft";
import type { CourseSnapshot } from "@core/snapshot";
import { cache } from "react";

import type {
  AccountDetail,
  AccountSummary,
  Account,
  CourseDetail,
  CourseSummary,
  DraftCourseRow,
  ExamDetail,
  VersionInfo,
} from "../types";
import { adminToken, syncUrl } from "./env";

/** An answer from the server other than 2xx: its error code (see lib/errors.ts) and detail. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: unknown,
  ) {
    super(`${status} ${code}`);
  }
}

/** Raw bytes for a request body (image uploads), with their type. */
interface Bytes {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
}

/** The Worker's answer as it came, for the admin token: only server code calls this. */
function request(method: string, pathname: string, body?: unknown): Promise<Response> {
  const raw = body !== undefined && typeof body === "object" && body !== null && "bytes" in body && body.bytes instanceof Uint8Array;
  return fetch(`${syncUrl()}/admin/v1${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${adminToken()}`,
      ...(body === undefined ? {} : { "Content-Type": raw ? (body as Bytes).contentType : "application/json" }),
    },
    body: body === undefined ? undefined : raw ? new Blob([(body as Bytes).bytes]) : JSON.stringify(body),
    cache: "no-store",
  });
}

/**
 * One call to the Worker's admin API. Only server code calls it: the admin token never
 * reaches a browser. Every answer is fresh (`no-store`); pages stream it in behind Suspense.
 */
async function call<T>(method: string, pathname: string, body?: unknown): Promise<T> {
  const response = await request(method, pathname, body);
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!response.ok) {
    const error = (parsed ?? {}) as { error?: string; detail?: unknown };
    throw new ApiError(response.status, error.error ?? "server_error", error.detail);
  }
  return parsed as T;
}

const seg = encodeURIComponent;

export type CourseFields = Partial<
  Pick<DraftCourseRow, "title" | "subtitle" | "kind" | "source" | "color" | "description" | "archived" | "parts">
>;

export type ChapterFields = Partial<Pick<DraftChapter, "title" | "section" | "summary" | "archived">>;
export type CardFields = Partial<Pick<DraftCard, "front" | "back" | "distractors" | "tags" | "quiz" | "archived" | "chapterId">>;
export type QuestionFields = Partial<
  Pick<DraftQuestion, "type" | "prompt" | "explanation" | "options" | "answer" | "shuffle" | "tags" | "archived" | "chapterId">
>;
export type ItemKind = "card" | "question";
const ITEM_PATH = { card: "cards", question: "questions" } as const;

export const api = {
  /** Memoized for one request: a page and its metadata may both ask. */
  courses: cache(() => call<{ courses: CourseSummary[] }>("GET", "/courses").then((r) => r.courses)),
  course: (id: string) => call<CourseDetail>("GET", `/courses/${seg(id)}`),
  createCourse: (fields: { id: string; title: string; kind: "course" | "book"; subtitle?: string | null; color?: string | null }) =>
    call<{ course: DraftCourseRow }>("POST", "/courses", fields).then((r) => r.course),
  updateCourse: (id: string, fields: CourseFields) =>
    call<{ course: DraftCourseRow }>("PATCH", `/courses/${seg(id)}`, fields).then((r) => r.course),
  deleteCourse: (id: string) => call<{ ok: true }>("DELETE", `/courses/${seg(id)}`),
  orderCourses: (ids: string[]) => call<{ ok: true }>("POST", "/courses/order", { ids }),

  createChapter: (course: string, fields: { localId: string; title: string; section?: string | null; summary?: string }) =>
    call<{ chapter: DraftChapter }>("POST", `/courses/${seg(course)}/chapters`, fields).then((r) => r.chapter),
  updateChapter: (course: string, chapter: string, fields: ChapterFields) =>
    call<{ chapter: DraftChapter }>("PATCH", `/courses/${seg(course)}/chapters/${seg(chapter)}`, fields).then((r) => r.chapter),
  deleteChapter: (course: string, chapter: string) => call<{ ok: true }>("DELETE", `/courses/${seg(course)}/chapters/${seg(chapter)}`),
  orderChapters: (course: string, ids: string[]) => call<{ ok: true }>("POST", `/courses/${seg(course)}/chapters/order`, { ids }),

  createCard: (course: string, fields: CardFields & { chapterId: string }) =>
    call<{ card: DraftCard }>("POST", `/courses/${seg(course)}/cards`, fields).then((r) => r.card),
  updateCard: (course: string, id: string, fields: CardFields) =>
    call<{ card: DraftCard }>("PATCH", `/courses/${seg(course)}/cards/${seg(id)}`, fields).then((r) => r.card),
  createQuestion: (course: string, fields: QuestionFields & { chapterId: string }) =>
    call<{ question: DraftQuestion }>("POST", `/courses/${seg(course)}/questions`, fields).then((r) => r.question),
  updateQuestion: (course: string, id: string, fields: QuestionFields) =>
    call<{ question: DraftQuestion }>("PATCH", `/courses/${seg(course)}/questions/${seg(id)}`, fields).then((r) => r.question),
  setItemArchived: (kind: ItemKind, course: string, id: string, archived: boolean) =>
    call<unknown>("PATCH", `/courses/${seg(course)}/${ITEM_PATH[kind]}/${seg(id)}`, { archived }),
  moveItemToChapter: (kind: ItemKind, course: string, id: string, chapterId: string) =>
    call<unknown>("PATCH", `/courses/${seg(course)}/${ITEM_PATH[kind]}/${seg(id)}`, { chapterId }),
  deleteItem: (kind: ItemKind, course: string, id: string) =>
    call<{ ok: true }>("DELETE", `/courses/${seg(course)}/${ITEM_PATH[kind]}/${seg(id)}`),
  orderItems: (kind: ItemKind, course: string, chapterId: string, ids: string[]) =>
    call<{ ok: true }>("POST", `/courses/${seg(course)}/${ITEM_PATH[kind]}/order`, { chapterId, ids }),

  /** Stores image bytes once, by fingerprint (the server checks it). */
  putBlob: (sha256: string, bytes: Uint8Array<ArrayBuffer>, contentType: string) =>
    call<{ sha256: string; bytes: number; stored: boolean }>("PUT", `/blobs/${sha256}`, { bytes, contentType } satisfies Bytes),
  putImage: (course: string, image: Omit<DraftImage, "createdAt">) =>
    call<{ image: DraftImage }>("POST", `/courses/${seg(course)}/images`, image).then((r) => r.image),
  deleteImage: (course: string, key: string) => call<{ ok: true }>("DELETE", `/courses/${seg(course)}/images?key=${seg(key)}`),
  putFigure: (course: string, figure: Omit<DraftFigure, "updatedAt">) =>
    call<{ figure: DraftFigure }>("PUT", `/courses/${seg(course)}/figures`, figure).then((r) => r.figure),
  deleteFigure: (course: string, key: string) => call<{ ok: true }>("DELETE", `/courses/${seg(course)}/figures?key=${seg(key)}`),
  /** An image's bytes, streamed as the Worker sends them. */
  image: (sha256: string) => request("GET", `/images/${sha256}`),

  versions: (id: string) => call<{ versions: VersionInfo[] }>("GET", `/courses/${seg(id)}/versions`).then((r) => r.versions),
  version: (id: string, version: number) => call<CourseSnapshot>("GET", `/courses/${seg(id)}/versions/${version}`),
  publish: (id: string, snapshot: CourseSnapshot, note: string | null) =>
    call<{ version: { version: number; publishedAt: number } }>("POST", `/courses/${seg(id)}/versions`, { snapshot, note }),
  republish: (id: string, version: number, note: string | null) =>
    call<{ version: { version: number } }>("POST", `/courses/${seg(id)}/versions/${version}/republish`, note ? { note } : {}),

  accounts: cache(() => call<{ accounts: AccountSummary[] }>("GET", "/accounts").then((r) => r.accounts)),
  account: cache((id: string) => call<AccountDetail>("GET", `/accounts/${seg(id)}?tz=210`)),
  createAccount: (label: string, courses: string[]) =>
    call<{ code: string; account: Account }>("POST", "/accounts", { label, courses }),
  updateAccount: (id: string, fields: { label?: string | null; disabled?: boolean; editor?: boolean }) =>
    call<{ ok: true }>("PATCH", `/accounts/${seg(id)}`, fields),
  enroll: (id: string, course: string) => call<{ ok: true }>("PUT", `/accounts/${seg(id)}/enrollments/${seg(course)}`),
  unenroll: (id: string, course: string) => call<{ ok: true }>("DELETE", `/accounts/${seg(id)}/enrollments/${seg(course)}`),
  exam: (id: string, exam: string) =>
    call<{ exam: ExamDetail }>("GET", `/accounts/${seg(id)}/exams/${seg(exam)}`).then((r) => r.exam),
};
