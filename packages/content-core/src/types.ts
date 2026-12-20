/**
 * The compiled content model.
 *
 * `scripts/content/build.ts` turns the authored files in `content/` into data of
 * these shapes (src/catalog/generated/catalog.json). The app only ever reads this
 * model — it never parses Markdown or YAML at runtime.
 *
 * Changing a shape here means changing the build script and bumping
 * CATALOG_SCHEMA_VERSION so stale generated files are caught early.
 */

export const CATALOG_SCHEMA_VERSION = 3;

/* ------------------------------------------------------------------ */
/* Rich text                                                           */
/* ------------------------------------------------------------------ */

/** A run of text with uniform formatting. */
export interface Inline {
  text: string;
  bold?: true;
  italic?: true;
  code?: true;
  strike?: true;
  href?: string;
}

export type CalloutVariant = 'note' | 'tip' | 'warning' | 'important' | 'definition' | 'example' | 'lecture';

export type TableAlign = 'left' | 'center' | 'right' | null;

/** A bundled image. `asset` is a key into src/catalog/generated/assets.ts. */
export interface ImageRef {
  asset: string;
  width: number;
  height: number;
}

/** One numbered badge drawn on a figure. `x`/`y` are its centre in image pixels. */
export interface FigureLabel {
  n: number;
  x: number;
  y: number;
  name: string;
}

/**
 * The numbered badges of a figure image, for the interactive figure: tapping a
 * number shows its name. Authored next to the image as `<name>.labels.yml`.
 */
export interface FigureLabels {
  /** Pixel size of the numbered image the positions refer to. */
  width: number;
  height: number;
  /** Badge radius in image pixels. */
  radius: number;
  labels: FigureLabel[];
}

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; content: Inline[] }
  | { type: 'paragraph'; content: Inline[] }
  | { type: 'list'; ordered: boolean; start: number; items: Block[][] }
  | { type: 'quote'; children: Block[] }
  | { type: 'callout'; variant: CalloutVariant; title?: string; children: Block[] }
  | ({ type: 'image'; alt: string } & ImageRef)
  | { type: 'code'; text: string }
  | { type: 'table'; align: TableAlign[]; header: Inline[][]; rows: Inline[][][] }
  | { type: 'divider' };

export type BlockType = Block['type'];

/** Markdown compiled to blocks. */
export type RichText = Block[];

/* ------------------------------------------------------------------ */
/* Content entities                                                    */
/* ------------------------------------------------------------------ */

export type CourseKind = 'course' | 'book';

/** A group of chapters inside a course, e.g. one chapter of the textbook. */
export interface CoursePart {
  title: string;
  chapterIds: string[];
  /** The book (source) this part belongs to, when the course is split into books. */
  bookId?: string;
}

export type BookKind = 'jozve' | 'book' | 'glossary';

/**
 * One source of a course, shown as its own volume on the course's shelf: the professor's
 * notes (jozve), a book, or the glossary. It has its own chapters, and so its own learning and
 * review. An optional field: content without books reads the same as before.
 */
export interface CourseBook {
  id: string;
  kind: BookKind;
  title: string;
  subtitle?: string;
  author?: string;
  color?: string;
  /** Indexes into the course's `parts`, in order. */
  partIndexes: number[];
  /** Its chapters in reading order. */
  chapterIds: string[];
}

export interface Course {
  id: string;
  kind: CourseKind;
  title: string;
  subtitle?: string;
  /** Bibliographic source, e.g. the book a summary was made from. */
  source?: string;
  /** Accent color (#RRGGBB) used for the course in lists. */
  color?: string;
  description: RichText;
  /** Every chapter in reading order (the parts flattened, when there are parts). */
  chapterIds: string[];
  /** Grouping of the chapters; empty when the course is not grouped. */
  parts: CoursePart[];
  /** The course's sources, in shelf order; absent when the course is not split into books. */
  books?: CourseBook[];
}

export interface Chapter {
  id: string;
  courseId: string;
  title: string;
  /** 1-based position inside the course. */
  number: number;
  /** The book's own number for this section, e.g. "۲-۲-۱". */
  section?: string;
  /** The course book (source) this chapter is in, when the course is split into books. */
  bookId?: string;
  summary: RichText;
  cardIds: string[];
  questionIds: string[];
}

export interface Flashcard {
  id: string;
  courseId: string;
  chapterId: string;
  front: RichText;
  back: RichText;
  /** Plain-text version of `back`, used to build auto multiple-choice questions. */
  backText: string;
  backHasImage: boolean;
  tags: string[];
  /** Whether this card may be turned into an auto-generated multiple-choice question. */
  quiz: boolean;
  /** Author-supplied wrong answers for the auto multiple-choice question. */
  distractors: RichText[];
}

interface QuestionBase {
  id: string;
  courseId: string;
  chapterId: string;
  prompt: RichText;
  explanation: RichText;
  tags: string[];
}

export interface ChoiceQuestion extends QuestionBase {
  type: 'choice';
  options: RichText[];
  /** 0-based indexes of the correct options (more than one = multi-select). */
  correct: number[];
  shuffle: boolean;
}

export interface TrueFalseQuestion extends QuestionBase {
  type: 'truefalse';
  answer: boolean;
}

export interface OpenQuestion extends QuestionBase {
  type: 'open';
  answer: RichText;
  /** The mark key: the points a full answer makes, ticked one by one when marking. Absent when the question has none. */
  key?: RichText[];
}

export type Question = ChoiceQuestion | TrueFalseQuestion | OpenQuestion;
export type QuestionType = Question['type'];

export interface CatalogData {
  schemaVersion: number;
  /** Short hash of the compiled content; changes whenever any content changes. */
  contentHash: string;
  courses: Course[];
  chapters: Chapter[];
  cards: Flashcard[];
  questions: Question[];
  /** Interactive figure labels, keyed by the image's asset key. */
  figures: Record<string, FigureLabels>;
}
