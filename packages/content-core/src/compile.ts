/**
 * Compiles one course from its authored form (Markdown text, card and question fields,
 * figure labels) to the content model the app reads.
 *
 * Where the course came from does not matter here: the file build reads it from
 * content/courses/**, the admin panel from the server's draft. Both call this, so a course
 * compiles to exactly the same thing whichever way it was written.
 */
import { compileMarkdown, hasImage, plainText } from './markdown';
import { extnameKey, joinKey } from './paths';
import type { BookFile } from './schema';
import type {
  Chapter,
  Course,
  CourseBook,
  CourseKind,
  CoursePart,
  FigureLabel,
  FigureLabels,
  Flashcard,
  ImageRef,
  Question,
  RichText,
} from './types';

export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'] as const;

/* ------------------------------------------------------------------ */
/* Problems                                                            */
/* ------------------------------------------------------------------ */

export interface Problem {
  /** What the problem is in: a file path for the file build, a label such as a chapter title in the panel. */
  file: string;
  message: string;
  /** The id of the card, question or chapter it is about, when there is one (the panel links to it). */
  ref?: string;
}

export class Problems {
  readonly errors: Problem[] = [];
  readonly warnings: Problem[] = [];
  error(file: string, message: string, ref?: string): void {
    this.errors.push(ref === undefined ? { file, message } : { file, message, ref });
  }
  warn(file: string, message: string, ref?: string): void {
    this.warnings.push(ref === undefined ? { file, message } : { file, message, ref });
  }
}

/** Where an item was written, for messages: its file and a short description ("card #3"). */
export interface Origin {
  file: string;
  where: string;
  /** Id the panel links a problem to. */
  ref?: string;
}

/* ------------------------------------------------------------------ */
/* Authored form                                                       */
/* ------------------------------------------------------------------ */

export interface CardSource {
  id: string;
  front: string;
  back: string;
  tags: string[];
  quiz: boolean;
  distractors?: string[];
  origin: Origin;
}

interface QuestionSourceBase {
  id: string;
  prompt: string;
  explanation?: string;
  tags: string[];
  origin: Origin;
}

export type QuestionSource =
  | (QuestionSourceBase & {
      type: 'choice';
      options: string[];
      /** 1-based number of the correct option, or a list of them. */
      answer: number | number[];
      shuffle: boolean;
    })
  | (QuestionSourceBase & { type: 'truefalse'; answer: boolean })
  | (QuestionSourceBase & { type: 'open'; answer: string; key?: string[] });

/** The numbered badges of one figure image. */
export interface FigureSource {
  /** The numbered image, relative to `dir`. */
  image: string;
  /** Asset directory `image` is relative to. */
  dir: string;
  width: number;
  height: number;
  radius: number;
  labels: FigureLabel[];
  origin: Origin;
}

export interface ChapterSource {
  /** The chapter's id inside its course; its full id is `<course id>.<local id>`. */
  localId: string;
  title: string;
  section?: string;
  /** Markdown. */
  summary: string;
  /** Asset directory that images in this chapter's Markdown are relative to. */
  assetDir: string;
  /** Reading order; ties are broken by `sortName`. Parts, when the course has them, decide instead. */
  order: number;
  sortName: string;
  cards: CardSource[];
  questions: QuestionSource[];
  figures: FigureSource[];
  /** The chapter's own file (its summary), for messages about the chapter as a whole. */
  file: string;
}

export interface PartSource {
  title: string;
  /** Chapter local ids, in reading order. */
  chapters: string[];
  book?: BookFile;
}

export interface CourseSource {
  id: string;
  title: string;
  subtitle?: string;
  kind: CourseKind;
  source?: string;
  color?: string;
  /** Markdown. */
  description?: string;
  /** Asset directory that images in the description are relative to. */
  assetDir: string;
  parts?: PartSource[];
  /** In the order they are processed; reading order comes from `order` (or `parts`). */
  chapters: ChapterSource[];
  /** The course's own file, for messages about the course as a whole. */
  file: string;
}

/* ------------------------------------------------------------------ */
/* Compiling                                                           */
/* ------------------------------------------------------------------ */

/** What compiling needs to know about an image: its pixel size, and its fingerprint when there is one. */
export interface ImageMeta {
  width: number;
  height: number;
  bytes?: number;
  sha256?: string;
  contentType?: string;
}

export interface CompileContext {
  problems: Problems;
  /** The image with this asset key, or undefined when there is none. May throw for an unreadable image. */
  image(key: string): ImageMeta | undefined;
  /** How to name an asset key in an "image not found" message. Defaults to the key itself. */
  describe?(key: string): string;
}

export interface CompiledCourse {
  course: Course;
  /** In reading order, numbered. */
  chapters: Chapter[];
  /** In processing order (chapter by chapter, as the source lists them). */
  cards: Flashcard[];
  questions: Question[];
  /** Interactive figure labels, keyed by the numbered image's asset key. */
  figures: Record<string, FigureLabels>;
  /** Every image the course uses, by asset key. */
  images: Map<string, ImageMeta>;
}

export function compileCourse(source: CourseSource, ctx: CompileContext): CompiledCourse {
  const { problems } = ctx;
  const images = new Map<string, ImageMeta>();
  const courseId = source.id;

  const resolveImage = (src: string, baseDir: string): ImageRef => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(src)) {
      throw new Error(`remote image "${src}" — the app is offline; put the file in an images/ folder and link it relatively`);
    }
    const key = joinKey(baseDir, decodeURI(src));
    if (key === null) throw new Error(`image "${src}" is outside the content/ folder`);
    if (!(IMAGE_EXTENSIONS as readonly string[]).includes(extnameKey(key))) {
      throw new Error(`image "${src}" must be one of: ${IMAGE_EXTENSIONS.join(', ')}`);
    }
    let meta = images.get(key);
    if (!meta) {
      meta = ctx.image(key);
      if (!meta) throw new Error(`image not found: "${src}" (looked at ${ctx.describe ? ctx.describe(key) : key})`);
      images.set(key, meta);
    }
    return { asset: key, width: meta.width, height: meta.height };
  };

  /** Compiles a Markdown field; errors are recorded and an empty value returned. */
  const md = (text: string | undefined, baseDir: string, file: string, where: string, ref?: string): RichText => {
    if (!text) return [];
    try {
      return compileMarkdown(text, {
        resolveImage: (src) => resolveImage(src, baseDir),
        warn: (m) => problems.warn(file, `${where}: ${m}`, ref),
      });
    } catch (e) {
      problems.error(file, `${where}: ${(e as Error).message}`, ref);
      return [];
    }
  };

  const cards: Flashcard[] = [];
  const questions: Question[] = [];
  const figures: Record<string, FigureLabels> = {};
  const compiled: (Chapter & { order: number; sortName: string; localId: string })[] = [];

  for (const ch of source.chapters) {
    const chapterId = `${courseId}.${ch.localId}`;
    const chapter: Chapter & { order: number; sortName: string; localId: string } = {
      id: chapterId,
      courseId,
      title: ch.title,
      number: 0,
      section: ch.section,
      summary: md(ch.summary, ch.assetDir, ch.file, 'summary', chapterId),
      cardIds: [],
      questionIds: [],
      order: ch.order,
      sortName: ch.sortName,
      localId: ch.localId,
    };

    for (const c of ch.cards) {
      const { file, where } = c.origin;
      const ref = c.origin.ref ?? c.id;
      const back = md(c.back, ch.assetDir, file, `${where} back`, ref);
      cards.push({
        id: c.id,
        courseId,
        chapterId,
        front: md(c.front, ch.assetDir, file, `${where} front`, ref),
        back,
        backText: plainText(back),
        backHasImage: hasImage(back),
        tags: c.tags,
        quiz: c.quiz,
        distractors: (c.distractors ?? []).map((d, i) => md(d, ch.assetDir, file, `${where} distractor ${i + 1}`, ref)),
      });
      chapter.cardIds.push(c.id);
    }

    for (const q of ch.questions) {
      const { file, where } = q.origin;
      const ref = q.origin.ref ?? q.id;
      const base = {
        id: q.id,
        courseId,
        chapterId,
        prompt: md(q.prompt, ch.assetDir, file, `${where} prompt`, ref),
        explanation: md(q.explanation, ch.assetDir, file, `${where} explanation`, ref),
        tags: q.tags,
      };
      switch (q.type) {
        case 'choice': {
          const answers = Array.isArray(q.answer) ? q.answer : [q.answer];
          questions.push({
            ...base,
            type: 'choice',
            options: q.options.map((o, i) => md(o, ch.assetDir, file, `${where} option ${i + 1}`, ref)),
            correct: [...new Set(answers.map((a) => a - 1))].sort((a, b) => a - b),
            shuffle: q.shuffle,
          });
          break;
        }
        case 'truefalse':
          questions.push({ ...base, type: 'truefalse', answer: q.answer });
          break;
        case 'open':
          questions.push({
            ...base,
            type: 'open',
            answer: md(q.answer, ch.assetDir, file, `${where} answer`, ref),
            ...(q.key ? { key: q.key.map((p, i) => md(p, ch.assetDir, file, `${where} key point ${i + 1}`, ref)) } : {}),
          });
          break;
      }
      chapter.questionIds.push(q.id);
    }

    for (const f of ch.figures) {
      const { file } = f.origin;
      try {
        const ref = resolveImage(f.image, f.dir);
        if (ref.width !== f.width || ref.height !== f.height) {
          problems.error(file, `"${f.image}" is ${ref.width}×${ref.height}, but this file says ${f.width}×${f.height} — the badge positions no longer match`, f.origin.ref);
          continue;
        }
        if (figures[ref.asset]) {
          problems.error(file, `"${f.image}" already has labels`, f.origin.ref);
          continue;
        }
        figures[ref.asset] = {
          width: f.width,
          height: f.height,
          radius: f.radius,
          labels: [...f.labels].sort((a, b) => a.n - b.n).map(({ n, x, y, name }) => ({ n, x, y, name })),
        };
      } catch (e) {
        problems.error(file, (e as Error).message, f.origin.ref);
      }
    }

    if (chapter.summary.length === 0 && chapter.cardIds.length === 0 && chapter.questionIds.length === 0) {
      problems.warn(ch.file, 'chapter has no summary, cards or questions yet', chapterId);
    }
    compiled.push(chapter);
  }

  compiled.sort((a, b) => a.order - b.order || a.sortName.localeCompare(b.sortName, 'en', { numeric: true }));

  // Parts (the book's contents) decide grouping and reading order. Every chapter must be in
  // exactly one part, so regrouping can never hide a chapter or its cards.
  const parts: CoursePart[] = [];
  if (source.parts) {
    const byLocalId = new Map(compiled.map((c) => [c.localId, c]));
    const placed = new Set<string>();
    for (const part of source.parts) {
      const chapterIds: string[] = [];
      for (const localId of part.chapters) {
        const chapter = byLocalId.get(localId);
        if (!chapter) problems.error(source.file, `parts: "${part.title}" lists "${localId}", but there is no chapter with that id`);
        else if (placed.has(localId)) problems.error(source.file, `parts: chapter "${localId}" is listed more than once`);
        else {
          placed.add(localId);
          chapterIds.push(chapter.id);
        }
      }
      parts.push(part.book ? { title: part.title, chapterIds, bookId: part.book.id } : { title: part.title, chapterIds });
    }
    for (const chapter of compiled) {
      if (!placed.has(chapter.localId)) {
        problems.error(source.file, `parts: chapter "${chapter.localId}" (${chapter.sortName}) is not in any part`);
      }
    }
    const position = new Map(parts.flatMap((p) => p.chapterIds).map((id, i) => [id, i]));
    compiled.sort((a, b) => (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity));
  }

  const books = source.parts ? compileBooks(source.parts, parts, source.file, problems) : undefined;
  const bookOfChapter = new Map(parts.flatMap((p) => (p.bookId ? p.chapterIds.map((id) => [id, p.bookId!] as const) : [])));

  const chapters: Chapter[] = compiled.map((ch, i) => {
    const { order: _order, sortName: _sortName, localId: _localId, ...chapter } = ch;
    const bookId = bookOfChapter.get(chapter.id);
    return bookId ? { ...chapter, bookId, number: i + 1 } : { ...chapter, number: i + 1 };
  });

  const course: Course = {
    id: courseId,
    kind: source.kind,
    title: source.title,
    subtitle: source.subtitle,
    source: source.source,
    color: source.color,
    description: md(source.description, source.assetDir, source.file, 'description'),
    chapterIds: chapters.map((c) => c.id),
    parts,
    ...(books ? { books } : {}),
  };

  return { course, chapters, cards, questions, figures, images };
}

/**
 * The books of a course, from the `book` written on its parts: in order of first appearance,
 * each with its parts and chapters. Either every part names a book or none does, and parts of
 * one book carry the same description.
 */
function compileBooks(sourceParts: PartSource[], parts: CoursePart[], file: string, problems: Problems): CourseBook[] | undefined {
  const named = sourceParts.filter((p) => p.book).length;
  if (named === 0) return undefined;
  if (named < sourceParts.length) {
    for (const p of sourceParts) if (!p.book) problems.error(file, `parts: "${p.title}" names no book, but other parts do; every part needs one`);
    return undefined;
  }
  const books = new Map<string, CourseBook>();
  const described = new Map<string, string>();
  sourceParts.forEach((p, index) => {
    const { id, kind, title, subtitle, author, color } = p.book!;
    const description = JSON.stringify({ kind, title, subtitle, author, color });
    const book = books.get(id);
    if (!book) {
      books.set(id, {
        id,
        kind,
        title,
        ...(subtitle ? { subtitle } : {}),
        ...(author ? { author } : {}),
        ...(color ? { color } : {}),
        partIndexes: [index],
        chapterIds: [...parts[index].chapterIds],
      });
      described.set(id, description);
      return;
    }
    if (described.get(id) !== description) problems.error(file, `parts: book "${id}" is described differently on "${p.title}"; use one description (a YAML anchor)`);
    book.partIndexes.push(index);
    book.chapterIds.push(...parts[index].chapterIds);
  });
  return [...books.values()];
}
