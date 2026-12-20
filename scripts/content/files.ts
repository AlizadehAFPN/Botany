/**
 * Reads the authored content in content/courses/** into the source form that
 * packages/content-core compiles (CourseSource), checking every file on the way.
 *
 * Used by the build (`yarn content`) and by the importer that copies the content to the
 * server (`yarn content:import`). Cards and questions without an `id` get one here, and the
 * id is written back into the YAML file by the caller (see `pendingWrites`).
 */
import { createHash, randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { imageSize } from 'image-size';
import YAML, { isMap, isSeq, type Document } from 'yaml';

import type { CardSource, ChapterSource, CourseSource, FigureSource, ImageMeta, Problems, QuestionSource } from '../../packages/content-core/src/compile';
import { originalCourse, originalHolder, type Shipped } from '../../packages/content-core/src/guard';
import {
  BOOLEAN_ALIASES,
  cardSchema,
  chapterFrontmatterSchema,
  courseFileSchema,
  figureLabelsSchema,
  formatIssues,
  QUESTION_TYPE_ALIASES,
  questionSchema,
  SLUG_RE,
} from '../../packages/content-core/src/schema';

export const ROOT = path.resolve(__dirname, '..', '..');
export const CONTENT_DIR = path.join(ROOT, 'content');
export const COURSES_DIR = path.join(CONTENT_DIR, 'courses');

const ID_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
/** Persian or Arabic-Indic digits: not read as a folder's order number. */
const NON_ASCII_DIGIT_START = /^[۰-۹٠-٩]/;

const CONTENT_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export interface PendingWrite {
  file: string;
  doc: Document;
}

export interface ContentCourse {
  source: CourseSource;
  /** Library order: `order:` in course.yml, else the folder's number. */
  order: number;
  dir: string;
}

export interface ReadResult {
  /** In folder order. */
  courses: ContentCourse[];
  /** YAML files that had items without an id; ids were assigned in these documents. */
  pendingWrites: PendingWrite[];
}

/** Who claimed a card or question id first, for duplicate-id messages. */
interface ItemOwner {
  file: string;
  chapterId: string;
  where: string;
}

export function rel(p: string): string {
  return path.relative(ROOT, p).split(path.sep).join('/');
}

/** Asset key (path relative to content/) of a file or folder inside content/. */
export function assetKeyOf(abs: string): string {
  return path.relative(CONTENT_DIR, abs).split(path.sep).join('/');
}

function listDirs(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.startsWith('_') && e.name !== 'images')
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

/** `03-soil-texture` → { order: 3, slug: 'soil-texture' } */
function parseFolderName(name: string): { order?: number; slug: string } {
  const match = /^(\d+)[-_.\s]*(.*)$/.exec(name);
  if (!match) return { slug: name.toLowerCase() };
  return { order: Number(match[1]), slug: (match[2] || match[1]).toLowerCase() };
}

function newId(prefix: string, used: Set<string>): string {
  for (;;) {
    let id = `${prefix}-`;
    for (let i = 0; i < 6; i++) id += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
    if (!used.has(id)) return id;
  }
}

/**
 * Reads an image under content/ by its asset key: its pixel size (turned when the file says
 * it is rotated), byte size, SHA-256 and type. Results are cached per key.
 */
export function createImageReader(): (key: string) => ImageMeta | undefined {
  const cache = new Map<string, ImageMeta>();
  return (key) => {
    const cached = cache.get(key);
    if (cached) return cached;
    const abs = path.join(CONTENT_DIR, ...key.split('/'));
    if (!abs.startsWith(CONTENT_DIR + path.sep) || !fs.existsSync(abs)) return undefined;
    const bytes = fs.readFileSync(abs);
    const size = imageSize(bytes);
    if (!size.width || !size.height) throw new Error(`could not read the size of image "${key}"`);
    const rotated = size.orientation !== undefined && size.orientation >= 5;
    const meta: ImageMeta = {
      width: rotated ? size.height : size.width,
      height: rotated ? size.width : size.height,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      contentType: CONTENT_TYPES[path.extname(abs).toLowerCase()] ?? 'application/octet-stream',
    };
    cache.set(key, meta);
    return meta;
  };
}

/** Chapter ids as a course folder's summaries declare them (for telling an original course from its copy). */
function chapterLocalIdsOf(courseDir: string): string[] {
  return listDirs(courseDir).flatMap((name) => {
    const file = path.join(courseDir, name, 'summary.md');
    if (!fs.existsSync(file)) return [];
    try {
      const { frontmatter } = splitFrontmatter(fs.readFileSync(file, 'utf8'));
      const id = frontmatter ? (YAML.parse(frontmatter) as { id?: unknown } | null)?.id : undefined;
      return typeof id === 'string' ? [id] : [];
    } catch {
      return [];
    }
  });
}

/**
 * Reads every course folder. Problems go to `problems`; a course or chapter with a broken
 * file is left out (and reported), never half-read.
 */
export function readContent(problems: Problems, shipped: Shipped | null): ReadResult {
  const pendingWrites: PendingWrite[] = [];
  const itemOwners = new Map<string, ItemOwner>(); // card/question id → where it was first found

  /** Loads a YAML list file, assigning ids to items that lack one. */
  const loadItems = (file: string, prefix: string): unknown[] => {
    if (!fs.existsSync(file)) return [];
    const doc = YAML.parseDocument(fs.readFileSync(file, 'utf8'));
    if (doc.errors.length > 0) {
      doc.errors.forEach((e) => problems.error(file, e.message));
      return [];
    }
    if (doc.contents == null) return [];
    if (!isSeq(doc.contents)) {
      problems.error(file, 'must be a list — every item starts with "- "');
      return [];
    }
    let changed = false;
    const taken = new Set([...itemOwners.keys(), ...collectIds(doc)]);
    for (const node of doc.contents.items) {
      if (isMap(node) && !node.has('id')) {
        const id = newId(prefix, taken);
        taken.add(id);
        node.items.unshift(doc.createPair('id', id));
        changed = true;
      }
    }
    if (changed) pendingWrites.push({ file, doc });
    const items = doc.toJS() as unknown[];
    return Array.isArray(items) ? items : [];
  };

  const claimId = (id: string, file: string, chapterId: string, where: string): boolean => {
    const owner = itemOwners.get(id);
    if (!owner) {
      itemOwners.set(id, { file, chapterId, where });
      return true;
    }
    // Copied items keep their ids. Name the copy, so the fix never lands on the original,
    // whose id carries the review history.
    const original = originalHolder(shipped, id, owner.chapterId, chapterId);
    if (original === 'first') {
      problems.error(
        file,
        `${where}: id "${id}" is copied from ${rel(owner.file)} (${owner.where}), which had it in the last build. ` +
          `Delete the "id:" line here, in ${rel(file)}, and this copy gets a new id. Leave ${rel(owner.file)} as it is.`,
      );
    } else if (original === 'second') {
      problems.error(
        owner.file,
        `${owner.where}: id "${id}" is copied from ${rel(file)} (${where}), which had it in the last build. ` +
          `Delete the "id:" line here, in ${rel(owner.file)}, and this copy gets a new id. Leave ${rel(file)} as it is.`,
      );
    } else {
      problems.error(
        file,
        `${where}: id "${id}" is also used in ${rel(owner.file)} (${owner.where}). ` +
          'Delete the "id:" line of the one that was copied (never of the one with review history), and it gets a new id.',
      );
    }
    return false;
  };

  const courses: ContentCourse[] = [];
  const courseDirs = new Map<string, string>(); // course id → folder that claimed it first

  for (const courseDirName of listDirs(COURSES_DIR)) {
    const courseDir = path.join(COURSES_DIR, courseDirName);
    const courseFile = path.join(courseDir, 'course.yml');
    if (NON_ASCII_DIGIT_START.test(courseDirName)) {
      problems.error(courseDir, 'start the folder name with ASCII digits (0-9) for its order, e.g. "02-…": Persian digits are not read as a number');
      continue;
    }
    if (!fs.existsSync(courseFile)) {
      problems.error(courseDir, 'missing course.yml');
      continue;
    }
    const parsedCourse = courseFileSchema.safeParse(parseYaml(courseFile, problems));
    if (!parsedCourse.success) {
      formatIssues(parsedCourse.error).forEach((m) => problems.error(courseFile, m));
      continue;
    }
    const meta = parsedCourse.data;
    const folder = parseFolderName(courseDirName);
    if (!meta.id) {
      problems.error(
        courseFile,
        'add an "id:" (letters, digits, "-" and "_"), e.g. "id: soil-science". Progress is stored against it, so it ' +
          'must not change later — renaming the folder is then always safe.',
      );
      continue;
    }
    const courseId = meta.id;
    const firstDir = courseDirs.get(courseId);
    if (firstDir !== undefined) {
      const firstFile = path.join(firstDir, 'course.yml');
      const original = originalCourse(shipped, courseId, chapterLocalIdsOf(firstDir), chapterLocalIdsOf(courseDir));
      if (original === 'first') {
        problems.error(courseFile, `course id "${courseId}" belongs to ${rel(firstFile)}, which has its progress. Give this course an id of its own here, in ${rel(courseFile)}.`);
      } else if (original === 'second') {
        problems.error(firstFile, `course id "${courseId}" belongs to ${rel(courseFile)}, which has its progress. Give this course an id of its own here, in ${rel(firstFile)}.`);
      } else {
        problems.error(courseFile, `course id "${courseId}" is also used by ${rel(firstFile)}. Change the id of the new course, never of the one with progress.`);
      }
      continue;
    }
    courseDirs.set(courseId, courseDir);

    const chapters: ChapterSource[] = [];
    const chapterLocalIds = new Set<string>();

    for (const chapterDirName of listDirs(courseDir)) {
      const chapterDir = path.join(courseDir, chapterDirName);
      const summaryFile = path.join(chapterDir, 'summary.md');
      if (NON_ASCII_DIGIT_START.test(chapterDirName)) {
        problems.error(chapterDir, 'start the folder name with ASCII digits (0-9) for its order, e.g. "03-…": Persian digits are not read as a number');
        continue;
      }
      if (!fs.existsSync(summaryFile)) {
        problems.error(chapterDir, 'missing summary.md (it holds the chapter title, even if the body is empty)');
        continue;
      }
      const { frontmatter, body } = splitFrontmatter(fs.readFileSync(summaryFile, 'utf8'));
      const parsedFm = chapterFrontmatterSchema.safeParse(frontmatter ? YAML.parse(frontmatter) : {});
      if (!parsedFm.success) {
        formatIssues(parsedFm.error).forEach((m) => problems.error(summaryFile, `front matter ${m}`));
        continue;
      }
      const fm = parsedFm.data;
      const chapterFolder = parseFolderName(chapterDirName);
      if (!fm.id) {
        const suggestion = SLUG_RE.test(chapterFolder.slug) ? chapterFolder.slug : 'my-chapter';
        problems.error(
          summaryFile,
          `add an "id:" to the front matter (between the --- lines), e.g. "id: ${suggestion}". ` +
            'Chapters read are stored against it, so it must not change later.',
        );
        continue;
      }
      const localId = fm.id;
      if (chapterLocalIds.has(localId)) {
        problems.error(summaryFile, `chapter id "${localId}" is used twice in this course`);
        continue;
      }
      chapterLocalIds.add(localId);
      const chapterId = `${courseId}.${localId}`;

      const cards: CardSource[] = [];
      const cardsFile = path.join(chapterDir, 'cards.yml');
      loadItems(cardsFile, 'c').forEach((raw, index) => {
        const where = `card #${index + 1}`;
        const parsed = cardSchema.safeParse(raw);
        if (!parsed.success) {
          formatIssues(parsed.error).forEach((m) => problems.error(cardsFile, `${where} ${m}`));
          return;
        }
        const c = parsed.data;
        if (!claimId(c.id, cardsFile, chapterId, where)) return;
        cards.push({
          id: c.id,
          front: c.front,
          back: c.back,
          tags: c.tags,
          quiz: c.quiz,
          distractors: c.distractors,
          origin: { file: cardsFile, where },
        });
      });

      const questions: QuestionSource[] = [];
      const questionsFile = path.join(chapterDir, 'questions.yml');
      loadItems(questionsFile, 'q').forEach((raw, index) => {
        const where = `question #${index + 1}`;
        const parsed = questionSchema.safeParse(normalizeQuestion(raw));
        if (!parsed.success) {
          formatIssues(parsed.error).forEach((m) => problems.error(questionsFile, `${where} ${m}`));
          return;
        }
        const q = parsed.data;
        if (!claimId(q.id, questionsFile, chapterId, where)) return;
        questions.push({ ...q, origin: { file: questionsFile, where } });
      });

      // Interactive figures: images/<figure>.labels.yml
      const figures: FigureSource[] = [];
      const imagesDir = path.join(chapterDir, 'images');
      const labelFiles = fs.existsSync(imagesDir) ? fs.readdirSync(imagesDir).filter((f) => f.endsWith('.labels.yml')).sort() : [];
      for (const name of labelFiles) {
        const labelsFile = path.join(imagesDir, name);
        const parsed = figureLabelsSchema.safeParse(parseYaml(labelsFile, problems));
        if (!parsed.success) {
          formatIssues(parsed.error).forEach((m) => problems.error(labelsFile, m));
          continue;
        }
        const f = parsed.data;
        figures.push({
          image: f.numbered,
          dir: assetKeyOf(imagesDir),
          width: f.width,
          height: f.height,
          radius: f.radius,
          labels: f.labels,
          origin: { file: labelsFile, where: name },
        });
      }

      chapters.push({
        localId,
        title: fm.title,
        section: fm.section != null ? String(fm.section) : undefined,
        summary: body,
        assetDir: assetKeyOf(chapterDir),
        order: fm.order ?? chapterFolder.order ?? Number.MAX_SAFE_INTEGER,
        sortName: chapterDirName,
        cards,
        questions,
        figures,
        file: summaryFile,
      });
    }

    courses.push({
      source: {
        id: courseId,
        title: meta.title,
        subtitle: meta.subtitle,
        kind: meta.kind,
        source: meta.source,
        color: meta.color,
        description: meta.description,
        assetDir: assetKeyOf(courseDir),
        parts: meta.parts,
        chapters,
        file: courseFile,
      },
      order: meta.order ?? folder.order ?? Number.MAX_SAFE_INTEGER,
      dir: courseDir,
    });
  }

  return { courses, pendingWrites };
}

function collectIds(doc: Document): string[] {
  const js = doc.toJS() as unknown;
  if (!Array.isArray(js)) return [];
  return js.flatMap((item) =>
    item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'
      ? [(item as { id: string }).id]
      : [],
  );
}

function parseYaml(file: string, problems: Problems): unknown {
  const doc = YAML.parseDocument(fs.readFileSync(file, 'utf8'));
  doc.errors.forEach((e) => problems.error(file, e.message));
  return doc.toJS() ?? {};
}

function splitFrontmatter(text: string): { frontmatter: string | null; body: string } {
  const match = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!match) return { frontmatter: null, body: text };
  return { frontmatter: match[1], body: text.slice(match[0].length) };
}

/** Accepts friendly spellings (type aliases, Persian true/false) and infers a missing `type`. */
function normalizeQuestion(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const q: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  if (typeof q.type === 'string') {
    q.type = QUESTION_TYPE_ALIASES[q.type.trim().toLowerCase()] ?? q.type;
  } else if (q.type === undefined) {
    q.type = Array.isArray(q.options) ? 'choice' : typeof q.answer === 'boolean' ? 'truefalse' : 'open';
  }
  if (q.type === 'truefalse' && typeof q.answer === 'string') {
    const value = BOOLEAN_ALIASES[q.answer.trim()];
    if (value !== undefined) q.answer = value;
  }
  if (q.type === 'open' && typeof q.answer === 'number') q.answer = String(q.answer);
  return q;
}
