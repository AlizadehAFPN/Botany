/**
 * A published course: one immutable file the server keeps for every version of a course
 * (R2 `courses/<id>/v<version>.json`) and the app downloads and keeps on the phone.
 *
 * It holds the compiled content of that course only, plus the fingerprint of every image it
 * uses. Images are separate files named by their SHA-256 (R2 `img/<sha256>`), so a new
 * version downloads only the images that changed, and two courses never store one image twice.
 */
import type { CompiledCourse } from './compile';
import { CATALOG_SCHEMA_VERSION, type Chapter, type Course, type FigureLabels, type Flashcard, type Question, type RichText } from './types';

/** Version of the snapshot envelope (not of the content model, which is `schemaVersion`). */
export const SNAPSHOT_FORMAT = 1;

export interface SnapshotImage {
  sha256: string;
  bytes: number;
  width: number;
  height: number;
  /** MIME type, e.g. image/jpeg. */
  type: string;
}

export interface CourseSnapshot {
  format: number;
  /** CATALOG_SCHEMA_VERSION of the content model this was compiled to. */
  schemaVersion: number;
  courseId: string;
  /** 1, 2, 3… for each publication of this course. */
  version: number;
  publishedAt: number;
  /** Hash of the content below: equal hashes mean nothing in the course changed. */
  contentHash: string;
  course: Course;
  chapters: Chapter[];
  cards: Flashcard[];
  questions: Question[];
  figures: Record<string, FigureLabels>;
  /** Every image the course uses, by asset key (the key image blocks refer to). */
  images: Record<string, SnapshotImage>;
}

/** One course in the list the app shows: what is published, without the content itself. */
export interface CatalogEntry {
  id: string;
  kind: Course['kind'];
  title: string;
  subtitle?: string;
  source?: string;
  color?: string;
  description: RichText;
  version: number;
  publishedAt: number;
  chapters: number;
  cards: number;
  questions: number;
  /** Download size: the snapshot plus every image it uses. */
  bytes: number;
}

/** A course as the app's course list has it (GET /v1/catalog): its latest version, and whether this account studies it. */
export interface ListedCourse extends CatalogEntry {
  /** Of the latest version: a phone that has content with this hash has nothing to download. */
  contentHash: string;
  /** Content model of the latest version: an app that knows an older one keeps what it has. */
  schemaVersion: number;
  enrolled: boolean;
  /** No longer offered: listed only for accounts that already study it. */
  archived: boolean;
}

/** Hex SHA-256 of a string, with the Web Crypto API (Node, browsers and Workers all have it). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The content of a compiled course as it goes into a snapshot. Every image must carry its
 * fingerprint, size and type (images uploaded to the server always do).
 */
export function snapshotContent(compiled: CompiledCourse): Pick<CourseSnapshot, 'course' | 'chapters' | 'cards' | 'questions' | 'figures' | 'images'> {
  const images: Record<string, SnapshotImage> = {};
  for (const key of [...compiled.images.keys()].sort()) {
    const meta = compiled.images.get(key)!;
    if (!meta.sha256 || meta.bytes === undefined || !meta.contentType) {
      throw new Error(`image "${key}" has no fingerprint; upload it again`);
    }
    images[key] = { sha256: meta.sha256, bytes: meta.bytes, width: meta.width, height: meta.height, type: meta.contentType };
  }
  return {
    course: compiled.course,
    chapters: compiled.chapters,
    cards: compiled.cards,
    questions: compiled.questions,
    figures: compiled.figures,
    images,
  };
}

/** The text a content hash is taken of. Tools without Web Crypto hash this themselves (first 16 hex digits of SHA-256). */
export function contentHashText(content: ReturnType<typeof snapshotContent>): string {
  const { course, chapters, cards, questions, figures, images } = content;
  return JSON.stringify({ schemaVersion: CATALOG_SCHEMA_VERSION, course, chapters, cards, questions, figures, images });
}

/** Hash of a snapshot's content, the same however and wherever it is computed. */
export async function contentHashOf(content: ReturnType<typeof snapshotContent>): Promise<string> {
  return (await sha256Hex(contentHashText(content))).slice(0, 16);
}

/** The catalog entry the server lists for a published snapshot. */
export function catalogEntryOf(snapshot: CourseSnapshot, snapshotBytes: number): CatalogEntry {
  const { course } = snapshot;
  const imageBytes = Object.values(snapshot.images).reduce((sum, image) => sum + image.bytes, 0);
  return {
    id: course.id,
    kind: course.kind,
    title: course.title,
    subtitle: course.subtitle,
    source: course.source,
    color: course.color,
    description: course.description,
    version: snapshot.version,
    publishedAt: snapshot.publishedAt,
    chapters: snapshot.chapters.length,
    cards: snapshot.cards.length,
    questions: snapshot.questions.length,
    bytes: snapshotBytes + imageBytes,
  };
}
