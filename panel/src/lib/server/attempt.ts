import "server-only";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "../action-result";
import { errorMessage } from "../errors";
import { ApiError } from "./api";

/** Runs an action's work, refreshes every page on success, and turns failures into a Persian message. */
export async function attempt<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const value = await work();
    revalidatePath("/", "layout");
    return { ok: true, value };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, error: errorMessage(e.code, e.detail) };
    console.error("action failed", e);
    return { ok: false, error: "کار انجام نشد. اتصال را بررسی کن و دوباره امتحان کن." };
  }
}

/** Ids the server accepts for courses and chapters (its SLUG_RE); imported ones may use any script. */
export const SLUG = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,63}$/u;
/** Card and question ids (the server's ITEM_ID_RE). */
export const ITEM_ID = /^[\p{L}\p{N}][\p{L}\p{N}_-]{1,47}$/u;

export function checkSlug(id: unknown, notFound: "course_not_found" | "chapter_not_found"): asserts id is string {
  if (typeof id !== "string" || !SLUG.test(id)) throw new ApiError(404, notFound, null);
}

export function checkItemId(id: unknown): asserts id is string {
  if (typeof id !== "string" || !ITEM_ID.test(id)) throw new ApiError(404, "not_found", null);
}

export function badField(field: string): never {
  throw new ApiError(400, "bad_request", { field });
}

/** Trimmed text, cut to `max`; anything that is not a string is empty. */
export const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const orNull = (v: string) => (v === "" ? null : v);

/** Short labels (tags): trimmed, unique, at most 50 of 100 characters each. */
export function tagList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((t) => text(t, 100)).filter(Boolean))].slice(0, 50);
}
