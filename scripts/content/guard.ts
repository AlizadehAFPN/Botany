/**
 * Protects study progress while content is edited.
 *
 * Progress (reviews, schedules, chapters read) is stored against course, chapter, card and
 * question ids. The last generated catalog.json (committed with the content) is the record
 * of which ids already shipped. The build compares against it, so an id that disappears or
 * moves by mistake stops the build instead of silently cutting off its history.
 */
import type { CatalogData, RichText } from '../../src/catalog/types';
import { plainText } from './richtext';

export interface ShippedItem {
  chapterId: string;
  courseId: string;
  /** Start of the card's front or the question's prompt, to recognise it by. */
  label: string;
}

/** The ids of the previous build. */
export interface Shipped {
  courses: Set<string>;
  chapters: Map<string, { courseId: string; title: string }>;
  cards: Map<string, ShippedItem>;
  questions: Map<string, ShippedItem>;
}

export interface Removed {
  kind: 'course' | 'chapter' | 'card' | 'question';
  id: string;
  label: string;
}

const LABEL_LENGTH = 50;

function label(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > LABEL_LENGTH ? `${flat.slice(0, LABEL_LENGTH)}…` : flat;
}

function richLabel(value: unknown): string {
  return Array.isArray(value) ? label(plainText(value as RichText)) : '';
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const records = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isRecord) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/**
 * Reads the ids out of a previous catalog.json. Tolerant of older schema versions: only the
 * id fields are needed. Returns null when there is nothing usable (first build).
 */
export function readShipped(previous: unknown): Shipped | null {
  if (!isRecord(previous)) return null;
  const items = (list: unknown, text: string) =>
    new Map(
      records(list)
        .filter((r) => str(r.id))
        .map((r) => [str(r.id), { chapterId: str(r.chapterId), courseId: str(r.courseId), label: richLabel(r[text]) }]),
    );
  const shipped: Shipped = {
    courses: new Set(records(previous.courses).map((c) => str(c.id)).filter(Boolean)),
    chapters: new Map(
      records(previous.chapters)
        .filter((c) => str(c.id))
        .map((c) => [str(c.id), { courseId: str(c.courseId), title: label(str(c.title)) }]),
    ),
    cards: items(previous.cards, 'front'),
    questions: items(previous.questions, 'prompt'),
  };
  const total = shipped.courses.size + shipped.chapters.size + shipped.cards.size + shipped.questions.size;
  return total > 0 ? shipped : null;
}

/** Ids of the previous build that the new build no longer has. */
export function findRemoved(shipped: Shipped, data: Pick<CatalogData, 'courses' | 'chapters' | 'cards' | 'questions'>): Removed[] {
  const has = (list: { id: string }[]) => new Set(list.map((x) => x.id));
  const courses = has(data.courses);
  const chapters = has(data.chapters);
  const cards = has(data.cards);
  const questions = has(data.questions);
  const removed: Removed[] = [];
  for (const id of shipped.courses) if (!courses.has(id)) removed.push({ kind: 'course', id, label: '' });
  for (const [id, c] of shipped.chapters) if (!chapters.has(id)) removed.push({ kind: 'chapter', id, label: c.title });
  for (const [id, c] of shipped.cards) if (!cards.has(id)) removed.push({ kind: 'card', id, label: c.label });
  for (const [id, q] of shipped.questions) if (!questions.has(id)) removed.push({ kind: 'question', id, label: q.label });
  return removed;
}

/** Cards and questions that now sit in a different course than in the previous build. */
export function findMovedAcrossCourses(
  shipped: Shipped,
  data: Pick<CatalogData, 'cards' | 'questions'>,
): { id: string; from: string; to: string }[] {
  const moved: { id: string; from: string; to: string }[] = [];
  const check = (items: { id: string; courseId: string }[], before: Map<string, ShippedItem>) => {
    for (const item of items) {
      const was = before.get(item.id);
      if (was && was.courseId && was.courseId !== item.courseId) moved.push({ id: item.id, from: was.courseId, to: item.courseId });
    }
  };
  check(data.cards, shipped.cards);
  check(data.questions, shipped.questions);
  return moved;
}

/**
 * Of two chapters that both claim an item id, which one held it in the previous build:
 * 'first' (the one that claimed it first), 'second', or null when the build cannot tell.
 */
export function originalHolder(
  shipped: Shipped | null,
  id: string,
  firstChapterId: string,
  secondChapterId: string,
): 'first' | 'second' | null {
  const was = shipped?.cards.get(id) ?? shipped?.questions.get(id);
  if (!was || firstChapterId === secondChapterId) return null;
  if (was.chapterId === firstChapterId) return 'first';
  if (was.chapterId === secondChapterId) return 'second';
  return null;
}

/**
 * Of two course folders that both claim a course id, which one held it in the previous
 * build, judged by which folder's chapter ids the previous build had under that course.
 */
export function originalCourse(
  shipped: Shipped | null,
  courseId: string,
  firstChapterLocalIds: readonly string[],
  secondChapterLocalIds: readonly string[],
): 'first' | 'second' | null {
  if (!shipped?.courses.has(courseId)) return null;
  const known = (locals: readonly string[]) => locals.filter((l) => shipped.chapters.has(`${courseId}.${l}`)).length;
  const first = known(firstChapterLocalIds);
  const second = known(secondChapterLocalIds);
  if (first === second) return null;
  return first > second ? 'first' : 'second';
}
