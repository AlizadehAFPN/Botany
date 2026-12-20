/**
 * Schemas for the authored content files (content/courses/**).
 * Every file is validated against these before anything is generated, so a
 * typo in a YAML file fails the build with a clear message instead of
 * breaking the app at runtime.
 */
import { z } from 'zod';

/** Course and chapter ids: letters (any script), digits, `-` and `_`. */
export const SLUG_RE = /^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u;
/**
 * Longest course or chapter id. A chapter's full id is `<course>.<chapter>` and the sync
 * server refuses ids over 200 characters (and with them the whole upload), so 2 × 64 + 1
 * keeps every chapter id well inside that.
 */
export const MAX_SLUG_LENGTH = 64;
/** Card and question ids, e.g. `c-k3f9a2`. */
export const ITEM_ID_RE = /^[\p{L}\p{N}][\p{L}\p{N}_-]{1,47}$/u;

const slug = z
  .string()
  .max(MAX_SLUG_LENGTH, `must be at most ${MAX_SLUG_LENGTH} characters`)
  .regex(SLUG_RE, 'only letters, digits, "-" and "_" are allowed');
const itemId = z.string().regex(ITEM_ID_RE, 'only letters, digits, "-" and "_" (2–48 characters)');
const markdown = z.string().trim().min(1, 'must not be empty');
const tags = z.array(z.string().trim().min(1)).default([]);

/**
 * One source a course is studied from, shown as its own volume on the course's shelf: the
 * professor's notes (jozve), a book, or a glossary. Written on every part that belongs to it
 * (a YAML anchor keeps it to one place: `book: &jozve {…}`, then `book: *jozve`).
 */
export const bookSchema = z.strictObject({
  id: slug,
  kind: z.enum(['jozve', 'book', 'glossary']),
  title: z.string().trim().min(1),
  subtitle: z.string().trim().optional(),
  /** Who wrote it, e.g. the professor or the book's authors. */
  author: z.string().trim().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'must look like #8A5A3B')
    .optional(),
});
export type BookFile = z.infer<typeof bookSchema>;

/** A group of chapters, e.g. one chapter of the textbook the course follows. */
export const partSchema = z.strictObject({
  title: z.string().trim().min(1),
  /** Chapter ids (the `id` in each chapter's summary.md front matter), in reading order. */
  chapters: z.array(slug).min(1, 'list at least one chapter'),
  /** The source this part comes from. Either every part names one, or none does. */
  book: bookSchema.optional(),
});

export const courseFileSchema = z.strictObject({
  /** Required (the build says so in plain words): progress is attached to it, so it must not follow the folder name. */
  id: slug.optional(),
  title: z.string().trim().min(1),
  subtitle: z.string().trim().optional(),
  kind: z.enum(['course', 'book']).default('course'),
  source: z.string().trim().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'must look like #8A5A3B')
    .optional(),
  order: z.number().optional(),
  description: z.string().optional(),
  /** Optional grouping that mirrors the book's contents. Changing it never touches card ids or progress. */
  parts: z.array(partSchema).optional(),
});
export type CourseFile = z.infer<typeof courseFileSchema>;

export const chapterFrontmatterSchema = z.strictObject({
  /** Required, like the course id: chapters read are stored as `<course id>.<chapter id>`. */
  id: slug.optional(),
  title: z.string().trim().min(1),
  /** The book's own number for this section, e.g. "۲-۲-۱". */
  section: z.union([z.string().trim().min(1), z.number()]).optional(),
  order: z.number().optional(),
});

export const cardSchema = z.strictObject({
  id: itemId,
  front: markdown,
  back: markdown,
  tags,
  /** Set to false to keep this card out of auto-generated multiple-choice questions. */
  quiz: z.boolean().default(true),
  /** Optional wrong answers for the auto-generated multiple-choice question. */
  distractors: z.array(markdown).optional(),
});
export type CardFile = z.infer<typeof cardSchema>;

/** Most points one written question's mark key may have. */
export const MAX_KEY_POINTS = 12;

const questionBase = {
  id: itemId,
  prompt: markdown,
  explanation: z.string().optional(),
  tags,
};

export const questionSchema = z.discriminatedUnion('type', [
  z
    .strictObject({
      ...questionBase,
      type: z.literal('choice'),
      options: z.array(markdown).min(2, 'needs at least 2 options'),
      /** 1-based number of the correct option, or a list of them. */
      answer: z.union([z.number().int().min(1), z.array(z.number().int().min(1)).min(1)]),
      shuffle: z.boolean().default(true),
    })
    .superRefine((q, ctx) => {
      const answers = Array.isArray(q.answer) ? q.answer : [q.answer];
      for (const a of answers) {
        if (a > q.options.length) {
          ctx.addIssue({
            code: 'custom',
            path: ['answer'],
            message: `answer ${a} is out of range — there are only ${q.options.length} options`,
          });
        }
      }
    }),
  z.strictObject({ ...questionBase, type: z.literal('truefalse'), answer: z.boolean() }),
  z.strictObject({
    ...questionBase,
    type: z.literal('open'),
    answer: markdown,
    /** The mark key: the points a full answer makes, each ticked on its own when marking. */
    key: z.array(markdown).min(2, 'a mark key needs at least 2 points').max(MAX_KEY_POINTS, `a mark key has at most ${MAX_KEY_POINTS} points`).optional(),
  }),
]);
export type QuestionFile = z.infer<typeof questionSchema>;

/** Friendly aliases accepted for `type:` in questions.yml. */
export const QUESTION_TYPE_ALIASES: Record<string, QuestionFile['type']> = {
  choice: 'choice',
  mcq: 'choice',
  'چندگزینه‌ای': 'choice',
  'چندگزینه ای': 'choice',
  truefalse: 'truefalse',
  tf: 'truefalse',
  'درست-نادرست': 'truefalse',
  'صحیح-غلط': 'truefalse',
  open: 'open',
  short: 'open',
  'تشریحی': 'open',
};

/** Persian spellings accepted for true/false answers. */
export const BOOLEAN_ALIASES: Record<string, boolean> = {
  'درست': true,
  'صحیح': true,
  'بله': true,
  'غلط': false,
  'نادرست': false,
  'خیر': false,
};

/** `images/<figure>.labels.yml`: where each numbered badge sits on a numbered figure, and its name. */
export const figureLabelsSchema = z
  .strictObject({
    /** The numbered image, relative to this file, e.g. `fig-2-2-plant-cell-num.jpg`. */
    numbered: z.string().trim().min(1),
    /** Pixel size of that image; the build checks it so positions can't silently drift. */
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    radius: z.number().positive(),
    labels: z
      .array(
        z.strictObject({
          n: z.number().int().min(1),
          x: z.number().min(0),
          y: z.number().min(0),
          name: z.string().trim().min(1),
        }),
      )
      .min(1, 'list at least one label'),
  })
  .superRefine((f, ctx) => {
    const seen = new Set<number>();
    f.labels.forEach((l, i) => {
      if (seen.has(l.n)) ctx.addIssue({ code: 'custom', path: ['labels', i, 'n'], message: `number ${l.n} is used twice` });
      seen.add(l.n);
      if (l.x > f.width || l.y > f.height) {
        ctx.addIssue({ code: 'custom', path: ['labels', i], message: `number ${l.n} is outside the ${f.width}×${f.height} image` });
      }
    });
  });

export function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const where = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
    return `${where}${issue.message}`;
  });
}
