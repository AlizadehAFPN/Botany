/**
 * Which chapter to read next. Pure: the screens ask for all courses (the Today card) or for
 * one course (the card on its page) and get the same answer wherever they ask.
 */

export interface ReadingMark {
  openedAt: number | null;
  completedAt: number | null;
}

/**
 * How the chapter was reached: `continue` is the chapter opened last and not finished, `next`
 * the first unread one after it, `start` the first chapter where nothing has been opened yet.
 */
export type NextReadingKind = 'continue' | 'next' | 'start';

export interface NextReading {
  chapterId: string;
  kind: NextReadingKind;
}

/**
 * A course's glossary («اصطلاحات») is the chapter whose own id is `terms`: every term of the
 * course with a short definition. It is looked things up in and studied through its cards, not
 * read through, so it is never offered as the chapter to read next and is left out of the
 * "read N of M chapters" counts. Its cards are reviewed like any other.
 */
export const GLOSSARY_CHAPTER = 'terms';

/** Whether this chapter (full id `<course>.<chapter>`) is its course's glossary. */
export function isGlossary(chapterId: string): boolean {
  return chapterId.slice(chapterId.indexOf('.') + 1) === GLOSSARY_CHAPTER;
}

/** The chapters there are to read, in order: all but the glossary. */
export function chaptersToRead(chapterIds: readonly string[]): string[] {
  return chapterIds.filter((id) => !isGlossary(id));
}

/**
 * `courses` in library order, each with its chapters in reading order; `marks` by chapter id.
 * Null when there is nothing left to read.
 */
export function nextReading(
  courses: readonly { chapterIds: readonly string[] }[],
  marks: ReadonlyMap<string, ReadingMark>,
): NextReading | null {
  const read = (id: string) => marks.get(id)?.completedAt != null;
  // Only chapters there are to read: opening the glossary does not make it the one to go on with.
  const lists = courses.map((course) => chaptersToRead(course.chapterIds));

  // The chapter opened most recently, among those that still exist here.
  let last: { id: string; at: number; course: readonly string[] } | undefined;
  for (const chapterIds of lists) {
    for (const id of chapterIds) {
      const at = marks.get(id)?.openedAt;
      if (at != null && (!last || at > last.at)) last = { id, at, course: chapterIds };
    }
  }

  if (!last) {
    // Nothing opened yet: begin at the first chapter that is not marked as read.
    const first = lists.flat().find((id) => !read(id));
    return first ? { chapterId: first, kind: 'start' } : null;
  }
  if (!read(last.id)) return { chapterId: last.id, kind: 'continue' };

  // Finished: go on in the same course, from the chapter after it and around to its start.
  const at = last.course.indexOf(last.id);
  const onward = [...last.course.slice(at + 1), ...last.course.slice(0, at)].find((id) => !read(id));
  if (onward) return { chapterId: onward, kind: 'next' };

  // That course is done: the first unread chapter of another one.
  const elsewhere = lists.flat().find((id) => !read(id));
  return elsewhere ? { chapterId: elsewhere, kind: 'next' } : null;
}
