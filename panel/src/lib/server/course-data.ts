import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import { ApiError, api } from "./api";

/** A course's whole draft, every id ever published, and its versions; once per request. 404 → the not-found page. */
export const loadCourse = cache(async (courseId: string) => {
  try {
    const [{ draft, published }, versions] = await Promise.all([api.course(courseId), api.versions(courseId)]);
    return { draft, published, versions, latest: versions[0] ?? null };
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  }
});

/** Chapters in reading order (the course's groups decide when it has them), archived ones left out. */
export function readingOrder<T extends { localId: string; position: number; archived: boolean }>(
  chapters: T[],
  parts: { chapters: string[] }[] | null,
): T[] {
  const active = chapters.filter((c) => !c.archived).sort((a, b) => a.position - b.position);
  if (!parts?.length) return active;
  const at = new Map(parts.flatMap((p) => p.chapters).map((id, i) => [id, i]));
  return [...active].sort((a, b) => (at.get(a.localId) ?? Infinity) - (at.get(b.localId) ?? Infinity));
}
