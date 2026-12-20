"use server";

/** Chapters, and the groups they are read in. See lib/parts.ts for the rules groups keep. */
import { redirect } from "next/navigation";

import type { ActionResult } from "./action-result";
import { cloneGroups, groupOf, withoutChapter, type Group } from "./parts";
import { ApiError, api } from "./server/api";
import { attempt, badField, checkSlug, orNull, text } from "./server/attempt";
import { requireAdmin } from "./server/session";

/** New chapters made in the panel: plain lowercase, like new courses. */
const NEW_CHAPTER_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

async function courseRow(courseId: string) {
  const course = (await api.courses()).find((c) => c.id === courseId);
  if (!course) throw new ApiError(404, "course_not_found", null);
  return course;
}

const saveGroups = (courseId: string, groups: Group[]) => api.updateCourse(courseId, { parts: groups.length ? groups : null });

/** Active chapters in reading order, for courses without groups. */
async function chapterOrder(courseId: string) {
  const { draft } = await api.course(courseId);
  return [...draft.chapters].sort((a, b) => a.position - b.position);
}

export interface NewChapter {
  localId: string;
  title: string;
  section: string;
  /** Index of the group to add it to (courses with groups), or null for a new group named `newGroup`. */
  group: number | null;
  newGroup: string;
}

export async function createChapter(courseId: string, input: NewChapter): Promise<ActionResult<{ localId: string }>> {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    const localId = text(input.localId, 64).toLowerCase();
    if (!NEW_CHAPTER_ID.test(localId)) badField("localId");
    const title = text(input.title, 300);
    if (!title) badField("title");
    const course = await courseRow(courseId);
    await api.createChapter(courseId, { localId, title, section: orNull(text(input.section, 100)), summary: "" });
    if (course.parts?.length) {
      const groups = cloneGroups(course.parts);
      const newGroup = text(input.newGroup, 300);
      if (input.group === null && newGroup) groups.push({ title: newGroup, chapters: [localId] });
      else {
        const at = input.group !== null && input.group >= 0 && input.group < groups.length ? input.group : groups.length - 1;
        groups[at].chapters.push(localId);
      }
      await saveGroups(courseId, groups);
    }
    return { localId };
  });
}

export async function updateChapter(courseId: string, localId: string, input: { title?: string; section?: string; summary?: string }) {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    checkSlug(localId, "chapter_not_found");
    const fields: { title?: string; section?: string | null; summary?: string } = {};
    if (input.title !== undefined) {
      fields.title = text(input.title, 300);
      if (!fields.title) badField("title");
    }
    if (input.section !== undefined) fields.section = orNull(text(input.section, 100));
    if (input.summary !== undefined) {
      if (typeof input.summary !== "string" || input.summary.length > 100_000) badField("summary");
      fields.summary = input.summary.trim();
    }
    const chapter = await api.updateChapter(courseId, localId, fields);
    return { updatedAt: chapter.updatedAt };
  });
}

/**
 * Archived chapters leave the phones at the next publication (progress stays) and leave their
 * group; brought back, a chapter joins the last group. Answers the group it joined, if any.
 */
export async function setChapterArchived(courseId: string, localId: string, archived: boolean): Promise<ActionResult<{ group: string | null }>> {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    checkSlug(localId, "chapter_not_found");
    const course = await courseRow(courseId);
    await api.updateChapter(courseId, localId, { archived });
    if (!course.parts?.length) return { group: null };
    if (archived) {
      if (groupOf(course.parts, localId) >= 0) await saveGroups(courseId, withoutChapter(course.parts, localId));
      return { group: null };
    }
    if (groupOf(course.parts, localId) >= 0) return { group: null };
    const groups = cloneGroups(course.parts);
    groups[groups.length - 1].chapters.push(localId);
    await saveGroups(courseId, groups);
    return { group: groups[groups.length - 1].title };
  });
}

/** Only a chapter with nothing ever published in it; the server refuses the others. Goes back to the course. */
export async function deleteChapter(courseId: string, localId: string) {
  await requireAdmin();
  const result = await attempt(async () => {
    checkSlug(courseId, "course_not_found");
    checkSlug(localId, "chapter_not_found");
    const course = await courseRow(courseId);
    await api.deleteChapter(courseId, localId);
    if (course.parts?.length && groupOf(course.parts, localId) >= 0) await saveGroups(courseId, withoutChapter(course.parts, localId));
    return null;
  });
  if (result.ok) redirect(`/courses/${encodeURIComponent(courseId)}`);
  return result;
}

/**
 * One step earlier or later in the reading order. In a course with groups, the first chapter
 * of a group moves up into the end of the group before it (and the last one down likewise).
 */
export async function moveChapter(courseId: string, localId: string, direction: -1 | 1) {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    checkSlug(localId, "chapter_not_found");
    const course = await courseRow(courseId);
    if (course.parts?.length) {
      const groups = cloneGroups(course.parts);
      const g = groupOf(groups, localId);
      if (g < 0) return null;
      const list = groups[g].chapters;
      const at = list.indexOf(localId);
      const to = at + direction;
      if (to >= 0 && to < list.length) {
        [list[at], list[to]] = [list[to], list[at]];
      } else {
        const next = g + direction;
        if (next < 0 || next >= groups.length) return null;
        list.splice(at, 1);
        if (direction < 0) groups[next].chapters.push(localId);
        else groups[next].chapters.unshift(localId);
      }
      await saveGroups(courseId, groups.filter((x) => x.chapters.length > 0));
      return null;
    }
    const all = await chapterOrder(courseId);
    const active = all.filter((c) => !c.archived).map((c) => c.localId);
    const at = active.indexOf(localId);
    const to = at + direction;
    if (at < 0 || to < 0 || to >= active.length) return null;
    [active[at], active[to]] = [active[to], active[at]];
    // Archived chapters keep their places after the active ones; their order no longer shows anywhere.
    await api.orderChapters(courseId, [...active, ...all.filter((c) => c.archived).map((c) => c.localId)]);
    return null;
  });
}

/** Moves a chapter to the end of another group, or into a new group (`newGroup`) at the end. */
export async function moveChapterToGroup(courseId: string, localId: string, group: number | null, newGroup: string) {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    checkSlug(localId, "chapter_not_found");
    const course = await courseRow(courseId);
    if (!course.parts?.length) return null;
    const groups = cloneGroups(course.parts);
    const title = text(newGroup, 300);
    let target: Group | undefined;
    if (group === null) {
      if (!title) badField("title");
      target = { title, chapters: [] };
      groups.push(target);
    } else target = groups[group];
    if (!target) throw new ApiError(404, "not_found", null);
    for (const g of groups) g.chapters = g.chapters.filter((c) => c !== localId);
    target.chapters.push(localId);
    await saveGroups(courseId, groups.filter((g) => g.chapters.length > 0));
    return null;
  });
}

export async function renameGroup(courseId: string, index: number, title: string) {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    const name = text(title, 300);
    if (!name) badField("title");
    const groups = cloneGroups((await courseRow(courseId)).parts ?? []);
    if (!groups[index]) throw new ApiError(404, "not_found", null);
    groups[index].title = name;
    await saveGroups(courseId, groups);
    return null;
  });
}

export async function moveGroup(courseId: string, index: number, direction: -1 | 1) {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    const groups = cloneGroups((await courseRow(courseId)).parts ?? []);
    const to = index + direction;
    if (!groups[index] || to < 0 || to >= groups.length) return null;
    [groups[index], groups[to]] = [groups[to], groups[index]];
    await saveGroups(courseId, groups);
    return null;
  });
}

/** Starts grouping a course that has none: every active chapter goes into one group, in today's order. */
export async function startGroups(courseId: string, title: string) {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    const name = text(title, 300);
    if (!name) badField("title");
    const course = await courseRow(courseId);
    if (course.parts?.length) return null;
    const chapters = (await chapterOrder(courseId)).filter((c) => !c.archived).map((c) => c.localId);
    if (!chapters.length) throw new ApiError(400, "no_chapters", null);
    await saveGroups(courseId, [{ title: name, chapters }]);
    return null;
  });
}
