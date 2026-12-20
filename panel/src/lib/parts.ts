/**
 * Chapter groups (a course's `parts`): when a course has them, they decide the reading order,
 * and every chapter that is not archived must be in exactly one group or the course will not
 * publish. These helpers keep that true; the server actions and the chapter list both use them.
 */
import type { PartSource } from "@core/compile";

export type Group = PartSource;

/** Keeps each group's book (the source it belongs to), which the panel does not edit. */
export const cloneGroups = (groups: Group[]): Group[] => groups.map((g) => ({ ...g, chapters: [...g.chapters] }));

/** The index of the group a chapter is in, or -1. */
export const groupOf = (groups: Group[], localId: string) => groups.findIndex((g) => g.chapters.includes(localId));

/** Takes a chapter out of every group; a group left empty goes too (an empty group cannot be published). */
export function withoutChapter(groups: Group[], localId: string): Group[] {
  return groups.map((g) => ({ ...g, chapters: g.chapters.filter((c) => c !== localId) })).filter((g) => g.chapters.length > 0);
}
