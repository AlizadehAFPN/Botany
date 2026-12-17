/**
 * Content compiler: content/courses/** → src/catalog/generated/{catalog.json,assets.ts}
 *
 *   npm run content          build once (fails with a list of problems)
 *   npm run content:watch    rebuild whenever a file under content/ changes
 *   npm run content:check    validate and verify the generated files are up to date (writes nothing)
 *
 * Cards and questions without an `id` get one assigned, and the id is written
 * back into the YAML file. Ids are what study progress is attached to, so once
 * assigned they must not change — edit the text freely, but keep the id.
 */
import { createHash, randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { imageSize } from 'image-size';
import YAML, { isMap, isSeq, type Document } from 'yaml';

import {
  CATALOG_SCHEMA_VERSION,
  type CatalogData,
  type Chapter,
  type Course,
  type CoursePart,
  type Flashcard,
  type FigureLabels,
  type ImageRef,
  type Question,
  type RichText,
} from '../../src/catalog/types';
import { compileMarkdown, hasImage, plainText } from './markdown';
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
} from './schema';

const ROOT = path.resolve(__dirname, '..', '..');
const CONTENT_DIR = path.join(ROOT, 'content');
const COURSES_DIR = path.join(CONTENT_DIR, 'courses');
const OUT_DIR = path.join(ROOT, 'src', 'catalog', 'generated');
const CATALOG_FILE = path.join(OUT_DIR, 'catalog.json');
const ASSETS_FILE = path.join(OUT_DIR, 'assets.ts');

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const LARGE_IMAGE_BYTES = 1.5 * 1024 * 1024;
const ID_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/* ------------------------------------------------------------------ */

class Problems {
  errors: string[] = [];
  warnings: string[] = [];
  error(file: string, message: string) {
    this.errors.push(`${rel(file)}: ${message}`);
  }
  warn(file: string, message: string) {
    this.warnings.push(`${rel(file)}: ${message}`);
  }
}

interface PendingWrite {
  file: string;
  doc: Document;
}

interface BuildResult {
  data: CatalogData;
  images: string[];
  pendingWrites: PendingWrite[];
  problems: Problems;
}

function rel(p: string): string {
  return path.relative(ROOT, p).split(path.sep).join('/');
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

function sha(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 12);
}

/* ------------------------------------------------------------------ */

function build(): BuildResult {
  const problems = new Problems();
  const images = new Map<string, ImageRef>();
  const pendingWrites: PendingWrite[] = [];
  const itemOwners = new Map<string, string>(); // card/question id → file
  const courses: Course[] = [];
  const chapters: Chapter[] = [];
  const cards: Flashcard[] = [];
  const questions: Question[] = [];
  const figures: Record<string, FigureLabels> = {};

  const resolveImage = (src: string, baseDir: string): ImageRef => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(src)) {
      throw new Error(`remote image "${src}" — the app is offline; put the file in an images/ folder and link it relatively`);
    }
    const abs = path.resolve(baseDir, decodeURI(src));
    if (!abs.startsWith(CONTENT_DIR + path.sep)) throw new Error(`image "${src}" is outside the content/ folder`);
    if (!IMAGE_EXTENSIONS.has(path.extname(abs).toLowerCase())) {
      throw new Error(`image "${src}" must be one of: ${[...IMAGE_EXTENSIONS].join(', ')}`);
    }
    if (!fs.existsSync(abs)) throw new Error(`image not found: "${src}" (looked at ${rel(abs)})`);
    const key = path.relative(CONTENT_DIR, abs).split(path.sep).join('/');
    let ref = images.get(key);
    if (!ref) {
      const bytes = fs.readFileSync(abs);
      const size = imageSize(bytes);
      if (!size.width || !size.height) throw new Error(`could not read the size of image "${src}"`);
      const rotated = size.orientation !== undefined && size.orientation >= 5;
      ref = {
        asset: key,
        width: rotated ? size.height : size.width,
        height: rotated ? size.width : size.height,
      };
      images.set(key, ref);
    }
    return ref;
  };

  /** Compiles a Markdown field; errors are recorded and an empty value returned. */
  const md = (source: string | undefined, baseDir: string, file: string, where: string): RichText => {
    if (!source) return [];
    try {
      return compileMarkdown(source, {
        resolveImage: (src) => resolveImage(src, baseDir),
        warn: (m) => problems.warn(file, `${where}: ${m}`),
      });
    } catch (e) {
      problems.error(file, `${where}: ${(e as Error).message}`);
      return [];
    }
  };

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

  const claimId = (id: string, file: string, where: string): boolean => {
    const owner = itemOwners.get(id);
    if (owner) {
      problems.error(file, `${where}: id "${id}" is already used in ${rel(owner)}`);
      return false;
    }
    itemOwners.set(id, file);
    return true;
  };

  const courseIds = new Set<string>();
  const courseOrder = new Map<string, number>();

  for (const courseDirName of listDirs(COURSES_DIR)) {
    const courseDir = path.join(COURSES_DIR, courseDirName);
    const courseFile = path.join(courseDir, 'course.yml');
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
    const courseId = meta.id ?? folder.slug;
    if (!SLUG_RE.test(courseId)) {
      problems.error(courseFile, `folder name "${courseDirName}" is not a valid id — add an "id:" field`);
      continue;
    }
    if (courseIds.has(courseId)) {
      problems.error(courseFile, `course id "${courseId}" is used by another course`);
      continue;
    }
    courseIds.add(courseId);
    courseOrder.set(courseId, meta.order ?? folder.order ?? Number.MAX_SAFE_INTEGER);

    const courseChapters: (Chapter & { order: number; dirName: string; localId: string })[] = [];
    const chapterLocalIds = new Set<string>();

    for (const chapterDirName of listDirs(courseDir)) {
      const chapterDir = path.join(courseDir, chapterDirName);
      const summaryFile = path.join(chapterDir, 'summary.md');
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
      const localId = fm.id ?? chapterFolder.slug;
      if (!SLUG_RE.test(localId)) {
        problems.error(summaryFile, `folder name "${chapterDirName}" is not a valid id — add "id:" to the front matter`);
        continue;
      }
      if (chapterLocalIds.has(localId)) {
        problems.error(summaryFile, `chapter id "${localId}" is used twice in this course`);
        continue;
      }
      chapterLocalIds.add(localId);
      const chapterId = `${courseId}.${localId}`;

      const chapter: Chapter & { order: number; dirName: string; localId: string } = {
        id: chapterId,
        courseId,
        title: fm.title,
        number: 0,
        section: fm.section != null ? String(fm.section) : undefined,
        summary: md(body, chapterDir, summaryFile, 'summary'),
        cardIds: [],
        questionIds: [],
        order: fm.order ?? chapterFolder.order ?? Number.MAX_SAFE_INTEGER,
        dirName: chapterDirName,
        localId,
      };

      const cardsFile = path.join(chapterDir, 'cards.yml');
      loadItems(cardsFile, 'c').forEach((raw, index) => {
        const where = `card #${index + 1}`;
        const parsed = cardSchema.safeParse(raw);
        if (!parsed.success) {
          formatIssues(parsed.error).forEach((m) => problems.error(cardsFile, `${where} ${m}`));
          return;
        }
        const c = parsed.data;
        if (!claimId(c.id, cardsFile, where)) return;
        const back = md(c.back, chapterDir, cardsFile, `${where} back`);
        cards.push({
          id: c.id,
          courseId,
          chapterId,
          front: md(c.front, chapterDir, cardsFile, `${where} front`),
          back,
          backText: plainText(back),
          backHasImage: hasImage(back),
          tags: c.tags,
          quiz: c.quiz,
          distractors: (c.distractors ?? []).map((d, i) => md(d, chapterDir, cardsFile, `${where} distractor ${i + 1}`)),
        });
        chapter.cardIds.push(c.id);
      });

      const questionsFile = path.join(chapterDir, 'questions.yml');
      loadItems(questionsFile, 'q').forEach((raw, index) => {
        const where = `question #${index + 1}`;
        const parsed = questionSchema.safeParse(normalizeQuestion(raw));
        if (!parsed.success) {
          formatIssues(parsed.error).forEach((m) => problems.error(questionsFile, `${where} ${m}`));
          return;
        }
        const q = parsed.data;
        if (!claimId(q.id, questionsFile, where)) return;
        const base = {
          id: q.id,
          courseId,
          chapterId,
          prompt: md(q.prompt, chapterDir, questionsFile, `${where} prompt`),
          explanation: md(q.explanation, chapterDir, questionsFile, `${where} explanation`),
          tags: q.tags,
        };
        switch (q.type) {
          case 'choice': {
            const answers = Array.isArray(q.answer) ? q.answer : [q.answer];
            questions.push({
              ...base,
              type: 'choice',
              options: q.options.map((o, i) => md(o, chapterDir, questionsFile, `${where} option ${i + 1}`)),
              correct: [...new Set(answers.map((a) => a - 1))].sort((a, b) => a - b),
              shuffle: q.shuffle,
            });
            break;
          }
          case 'truefalse':
            questions.push({ ...base, type: 'truefalse', answer: q.answer });
            break;
          case 'open':
            questions.push({ ...base, type: 'open', answer: md(q.answer, chapterDir, questionsFile, `${where} answer`) });
            break;
        }
        chapter.questionIds.push(q.id);
      });

      // Interactive figures: images/<figure>.labels.yml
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
        try {
          const ref = resolveImage(f.numbered, imagesDir);
          if (ref.width !== f.width || ref.height !== f.height) {
            problems.error(labelsFile, `"${f.numbered}" is ${ref.width}×${ref.height}, but this file says ${f.width}×${f.height} — the badge positions no longer match`);
            continue;
          }
          if (figures[ref.asset]) {
            problems.error(labelsFile, `"${f.numbered}" already has labels`);
            continue;
          }
          figures[ref.asset] = { width: f.width, height: f.height, radius: f.radius, labels: [...f.labels].sort((a, b) => a.n - b.n) };
        } catch (e) {
          problems.error(labelsFile, (e as Error).message);
        }
      }

      if (chapter.summary.length === 0 && chapter.cardIds.length === 0 && chapter.questionIds.length === 0) {
        problems.warn(chapterDir, 'chapter has no summary, cards or questions yet');
      }
      courseChapters.push(chapter);
    }

    courseChapters.sort((a, b) => a.order - b.order || a.dirName.localeCompare(b.dirName, 'en', { numeric: true }));

    // Parts (the book's contents) decide grouping and reading order. Every chapter must be in
    // exactly one part, so regrouping can never hide a chapter or its cards.
    const parts: CoursePart[] = [];
    if (meta.parts) {
      const byLocalId = new Map(courseChapters.map((c) => [c.localId, c]));
      const placed = new Set<string>();
      for (const part of meta.parts) {
        const chapterIds: string[] = [];
        for (const localId of part.chapters) {
          const chapter = byLocalId.get(localId);
          if (!chapter) problems.error(courseFile, `parts: "${part.title}" lists "${localId}", but there is no chapter with that id`);
          else if (placed.has(localId)) problems.error(courseFile, `parts: chapter "${localId}" is listed more than once`);
          else {
            placed.add(localId);
            chapterIds.push(chapter.id);
          }
        }
        parts.push({ title: part.title, chapterIds });
      }
      for (const chapter of courseChapters) {
        if (!placed.has(chapter.localId)) {
          problems.error(courseFile, `parts: chapter "${chapter.localId}" (${chapter.dirName}) is not in any part`);
        }
      }
      const position = new Map(parts.flatMap((p) => p.chapterIds).map((id, i) => [id, i]));
      courseChapters.sort((a, b) => (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity));
    }

    courseChapters.forEach((ch, i) => {
      const { order: _order, dirName: _dirName, localId: _localId, ...chapter } = ch;
      chapters.push({ ...chapter, number: i + 1 });
    });

    courses.push({
      id: courseId,
      kind: meta.kind,
      title: meta.title,
      subtitle: meta.subtitle,
      source: meta.source,
      color: meta.color,
      description: md(meta.description, courseDir, courseFile, 'description'),
      chapterIds: courseChapters.map((c) => c.id),
      parts,
    });
  }

  courses.sort((a, b) => courseOrder.get(a.id)! - courseOrder.get(b.id)! || a.title.localeCompare(b.title, 'fa'));

  for (const key of images.keys()) {
    const size = fs.statSync(path.join(CONTENT_DIR, key)).size;
    if (size > LARGE_IMAGE_BYTES) {
      problems.warn(path.join(CONTENT_DIR, key), `image is ${(size / 1024 / 1024).toFixed(1)} MB — consider compressing it`);
    }
  }

  const data: CatalogData = {
    schemaVersion: CATALOG_SCHEMA_VERSION,
    contentHash: '',
    courses,
    chapters,
    cards,
    questions,
    figures,
  };
  data.contentHash = sha(JSON.stringify(data) + [...images.keys()].sort().join('|'));

  return { data, images: [...images.keys()].sort(), pendingWrites, problems };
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

/* ------------------------------------------------------------------ */
/* Output                                                              */
/* ------------------------------------------------------------------ */

function renderCatalog(data: CatalogData): string {
  return `${JSON.stringify(data)}\n`;
}

function renderAssets(images: string[]): string {
  const fromOut = path.relative(OUT_DIR, CONTENT_DIR).split(path.sep).join('/');
  const lines = images.map((key) => `  ${JSON.stringify(key)}: require(${JSON.stringify(`${fromOut}/${key}`)}),`);
  return [
    '// AUTO-GENERATED by scripts/content/build.ts — do not edit. Run `npm run content` instead.',
    '/* eslint-disable */',
    '',
    'export const assets: Record<string, number> = {',
    ...lines,
    '};',
    '',
  ].join('\n');
}

function writeIfChanged(file: string, content: string): boolean {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === content) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return true;
}

function report(result: BuildResult) {
  const { problems, data, images } = result;
  for (const w of problems.warnings) console.warn(`  ⚠︎ ${w}`);
  for (const e of problems.errors) console.error(`  ✖ ${e}`);
  if (problems.errors.length === 0) {
    console.log(
      `  ✔ ${data.courses.length} courses · ${data.chapters.length} chapters · ${data.cards.length} cards · ` +
        `${data.questions.length} questions · ${images.length} images  (content ${data.contentHash})`,
    );
  } else {
    console.error(`\n  ${problems.errors.length} problem(s) — nothing was generated.`);
  }
}

function runOnce(mode: 'write' | 'check'): boolean {
  const result = build();
  report(result);
  if (result.problems.errors.length > 0) return false;

  const catalog = renderCatalog(result.data);
  const assets = renderAssets(result.images);

  if (mode === 'check') {
    const stale: string[] = [];
    if (result.pendingWrites.length > 0) {
      stale.push(...result.pendingWrites.map((w) => `${rel(w.file)} has items without an id`));
    }
    if (!fs.existsSync(CATALOG_FILE) || fs.readFileSync(CATALOG_FILE, 'utf8') !== catalog) stale.push(rel(CATALOG_FILE));
    if (!fs.existsSync(ASSETS_FILE) || fs.readFileSync(ASSETS_FILE, 'utf8') !== assets) stale.push(rel(ASSETS_FILE));
    if (stale.length > 0) {
      console.error(`  ✖ generated content is out of date — run \`npm run content\`:\n    ${stale.join('\n    ')}`);
      return false;
    }
    return true;
  }

  for (const { file, doc } of result.pendingWrites) {
    fs.writeFileSync(file, doc.toString({ lineWidth: 0 }));
    console.log(`  ✎ assigned ids in ${rel(file)}`);
  }
  const changed = [writeIfChanged(CATALOG_FILE, catalog), writeIfChanged(ASSETS_FILE, assets)].some(Boolean);
  console.log(changed ? '  → src/catalog/generated updated' : '  → src/catalog/generated already up to date');
  return true;
}

function watch() {
  runOnce('write');
  console.log(`\n  watching ${rel(CONTENT_DIR)}/ for changes…`);
  let timer: NodeJS.Timeout | undefined;
  fs.watch(CONTENT_DIR, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      console.log(`\n[${new Date().toLocaleTimeString()}] rebuilding…`);
      runOnce('write');
    }, 250);
  });
}

const args = new Set(process.argv.slice(2));
if (args.has('--watch')) {
  watch();
} else {
  const ok = runOnce(args.has('--check') ? 'check' : 'write');
  process.exitCode = ok ? 0 : 1;
}
