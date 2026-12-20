/**
 * A course as the server stores it while it is being written (the "draft"): rows the admin
 * panel edits one at a time. Publishing turns a draft into a CourseSource (this file), compiles
 * it (compile.ts) and stores the result as a new version (snapshot.ts).
 *
 * The server sends and accepts exactly these shapes, so they are the contract between the
 * Worker (server/sync), the admin panel and the importer.
 */
import type { CardSource, ChapterSource, CourseSource, FigureSource, ImageMeta, PartSource, Problems, QuestionSource } from './compile';
import { basenameKey, dirnameKey, joinKey } from './paths';
import { cardSchema, chapterFrontmatterSchema, courseFileSchema, figureLabelsSchema, formatIssues, questionSchema } from './schema';
import type { CourseKind, FigureLabel } from './types';

export interface DraftCourseRow {
  id: string;
  title: string;
  subtitle: string | null;
  kind: CourseKind;
  source: string | null;
  color: string | null;
  /** Markdown. */
  description: string | null;
  /** Asset directory the description's images are relative to, e.g. `courses/01-plant-anatomy-physiology`. */
  assetDir: string;
  /** Order in the library. */
  position: number;
  /** Grouping of chapters (local ids), or null for none. */
  parts: PartSource[] | null;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface DraftChapter {
  localId: string;
  title: string;
  section: string | null;
  /** Markdown. */
  summary: string;
  assetDir: string;
  position: number;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface DraftCard {
  id: string;
  /** Local id of the chapter. */
  chapterId: string;
  position: number;
  front: string;
  back: string;
  distractors: string[] | null;
  tags: string[];
  quiz: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export type QuestionType = 'choice' | 'truefalse' | 'open';

export interface DraftQuestion {
  id: string;
  chapterId: string;
  position: number;
  type: QuestionType;
  prompt: string;
  explanation: string | null;
  /** Choice questions: their options. Open questions: the points of their mark key, or null when they have none. */
  options: string[] | null;
  /** choice: 1-based option number or numbers · truefalse: boolean · open: Markdown answer. */
  answer: number | number[] | boolean | string;
  /** Choice questions: whether the options may be shuffled. */
  shuffle: boolean;
  tags: string[];
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface DraftImage {
  /** Asset key, e.g. `courses/01-plant-anatomy-physiology/01-plant-cell/images/fig-2-1-wood.jpg`. */
  key: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
  contentType: string;
  createdAt: number;
}

export interface DraftFigure {
  /** Asset key of the numbered image. */
  imageKey: string;
  chapterId: string;
  width: number;
  height: number;
  radius: number;
  labels: FigureLabel[];
  updatedAt: number;
}

export interface DraftCourse {
  course: DraftCourseRow;
  chapters: DraftChapter[];
  cards: DraftCard[];
  questions: DraftQuestion[];
  images: DraftImage[];
  figures: DraftFigure[];
}

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;
const optional = (value: string | null) => (value === null || value === '' ? undefined : value);

/**
 * The publishable form of a draft: archived chapters, cards and questions are left out, and
 * every field is checked with the same rules as the content files. Invalid items are reported
 * to `problems` (with their id as `ref`) and left out. Returns null when the course itself
 * is invalid.
 */
export function draftToSource(draft: DraftCourse, problems: Problems): { source: CourseSource; images: Map<string, ImageMeta> } | null {
  const c = draft.course;
  const courseLabel = `درس «${c.title}»`;
  const parsedCourse = courseFileSchema.safeParse({
    id: c.id,
    title: c.title,
    subtitle: optional(c.subtitle),
    kind: c.kind,
    source: optional(c.source),
    color: optional(c.color),
    description: optional(c.description),
    parts: c.parts ?? undefined,
  });
  if (!parsedCourse.success) {
    formatIssues(parsedCourse.error).forEach((m) => problems.error(courseLabel, m, c.id));
    return null;
  }
  const meta = parsedCourse.data;

  const chapters: ChapterSource[] = [];
  for (const ch of draft.chapters.filter((x) => !x.archived).sort(byPosition)) {
    const label = `فصل «${ch.title}»`;
    const ref = `${c.id}.${ch.localId}`;
    const fm = chapterFrontmatterSchema.safeParse({ id: ch.localId, title: ch.title, section: optional(ch.section) });
    if (!fm.success) {
      formatIssues(fm.error).forEach((m) => problems.error(label, m, ref));
      continue;
    }

    const cards: CardSource[] = [];
    draft.cards
      .filter((x) => x.chapterId === ch.localId && !x.archived)
      .sort(byPosition)
      .forEach((card, index) => {
        const where = `card #${index + 1}`;
        const parsed = cardSchema.safeParse({
          id: card.id,
          front: card.front,
          back: card.back,
          tags: card.tags,
          quiz: card.quiz,
          ...(card.distractors && card.distractors.length > 0 ? { distractors: card.distractors } : {}),
        });
        if (!parsed.success) {
          formatIssues(parsed.error).forEach((m) => problems.error(label, `${where} ${m}`, card.id));
          return;
        }
        cards.push({ ...parsed.data, origin: { file: label, where, ref: card.id } });
      });

    const questions: QuestionSource[] = [];
    draft.questions
      .filter((x) => x.chapterId === ch.localId && !x.archived)
      .sort(byPosition)
      .forEach((q, index) => {
        const where = `question #${index + 1}`;
        const parsed = questionSchema.safeParse({
          id: q.id,
          type: q.type,
          prompt: q.prompt,
          ...(optional(q.explanation) !== undefined ? { explanation: q.explanation } : {}),
          tags: q.tags,
          answer: q.answer,
          ...(q.type === 'choice' ? { options: q.options ?? [], shuffle: q.shuffle } : {}),
          ...(q.type === 'open' && q.options?.length ? { key: q.options } : {}),
        });
        if (!parsed.success) {
          formatIssues(parsed.error).forEach((m) => problems.error(label, `${where} ${m}`, q.id));
          return;
        }
        questions.push({ ...parsed.data, origin: { file: label, where, ref: q.id } });
      });

    const figures: FigureSource[] = [];
    for (const f of draft.figures.filter((x) => x.chapterId === ch.localId)) {
      const image = basenameKey(f.imageKey);
      const parsed = figureLabelsSchema.safeParse({ numbered: image, width: f.width, height: f.height, radius: f.radius, labels: f.labels });
      if (!parsed.success) {
        formatIssues(parsed.error).forEach((m) => problems.error(label, `figure ${image}: ${m}`, f.imageKey));
        continue;
      }
      figures.push({
        image,
        dir: dirnameKey(f.imageKey),
        width: parsed.data.width,
        height: parsed.data.height,
        radius: parsed.data.radius,
        labels: parsed.data.labels,
        origin: { file: label, where: image, ref: f.imageKey },
      });
    }

    chapters.push({
      localId: ch.localId,
      title: fm.data.title,
      section: fm.data.section != null ? String(fm.data.section) : undefined,
      summary: ch.summary,
      assetDir: ch.assetDir,
      order: ch.position,
      sortName: ch.localId,
      cards,
      questions,
      figures,
      file: label,
    });
  }

  const images = new Map<string, ImageMeta>(
    draft.images.map((i) => [i.key, { width: i.width, height: i.height, bytes: i.bytes, sha256: i.sha256, contentType: i.contentType }]),
  );

  return {
    source: {
      id: c.id,
      title: meta.title,
      subtitle: meta.subtitle,
      kind: meta.kind,
      source: meta.source,
      color: meta.color,
      description: meta.description,
      assetDir: c.assetDir,
      parts: meta.parts,
      chapters,
      file: courseLabel,
    },
    images,
  };
}

/**
 * A course read from content files, as a draft for the server (used by the importer).
 * Chapters get positions in reading order; cards and questions keep their order in the files.
 * Only the images the course uses are listed, and each must have its fingerprint.
 */
export function sourceToDraft(source: CourseSource, position: number, images: Map<string, ImageMeta>, now: number): DraftCourse {
  const sorted = [...source.chapters].sort(
    (a, b) => a.order - b.order || a.sortName.localeCompare(b.sortName, 'en', { numeric: true }),
  );
  const chapters: DraftChapter[] = sorted.map((ch, i) => ({
    localId: ch.localId,
    title: ch.title,
    section: ch.section ?? null,
    summary: ch.summary,
    assetDir: ch.assetDir,
    position: i,
    archived: false,
    createdAt: now,
    updatedAt: now,
  }));

  const cards: DraftCard[] = sorted.flatMap((ch) =>
    ch.cards.map((card, i) => ({
      id: card.id,
      chapterId: ch.localId,
      position: i,
      front: card.front,
      back: card.back,
      distractors: card.distractors ?? null,
      tags: card.tags,
      quiz: card.quiz,
      archived: false,
      createdAt: now,
      updatedAt: now,
    })),
  );

  const questions: DraftQuestion[] = sorted.flatMap((ch) =>
    ch.questions.map((q, i) => ({
      id: q.id,
      chapterId: ch.localId,
      position: i,
      type: q.type,
      prompt: q.prompt,
      explanation: q.explanation ?? null,
      options: q.type === 'choice' ? q.options : q.type === 'open' ? (q.key ?? null) : null,
      answer: q.answer,
      shuffle: q.type === 'choice' ? q.shuffle : true,
      tags: q.tags,
      archived: false,
      createdAt: now,
      updatedAt: now,
    })),
  );

  const figures: DraftFigure[] = sorted.flatMap((ch) =>
    ch.figures.map((f) => {
      const imageKey = joinKey(f.dir, f.image);
      if (imageKey === null) throw new Error(`figure "${f.image}" is outside the content folder`);
      return { imageKey, chapterId: ch.localId, width: f.width, height: f.height, radius: f.radius, labels: f.labels, updatedAt: now };
    }),
  );

  const draftImages: DraftImage[] = [...images.entries()].map(([key, meta]) => {
    if (!meta.sha256 || meta.bytes === undefined || !meta.contentType) throw new Error(`image "${key}" has no fingerprint`);
    return { key, sha256: meta.sha256, bytes: meta.bytes, width: meta.width, height: meta.height, contentType: meta.contentType, createdAt: now };
  });

  return {
    course: {
      id: source.id,
      title: source.title,
      subtitle: source.subtitle ?? null,
      kind: source.kind,
      source: source.source ?? null,
      color: source.color ?? null,
      description: source.description ?? null,
      assetDir: source.assetDir,
      position,
      parts: source.parts ?? null,
      archived: false,
      createdAt: now,
      updatedAt: now,
    },
    chapters,
    cards,
    questions,
    images: draftImages,
    figures,
  };
}
