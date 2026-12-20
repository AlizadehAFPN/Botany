/**
 * Content compiler: content/courses/** → src/catalog/generated/{catalog.json,seed.ts,seed/*.json}
 *
 *   yarn content                  build once (fails with a list of problems)
 *   yarn content:watch            rebuild whenever a file under content/ changes
 *   yarn content:check            validate and verify the generated files are up to date (writes nothing)
 *   yarn content --allow-removed  build even though ids of the last build are gone (deleted on purpose)
 *
 * Reading and checking the files is in files.ts; compiling one course is
 * packages/content-core/src/compile.ts, which the admin panel uses too.
 *
 * Since the courses moved to the server, these files are the app's *seed*: the courses it
 * ships with (one published snapshot per course, version 1, plus its images), so it works
 * offline from the first launch. The server's version 1 of each course is this same content
 * (scripts/content/import.ts copies it there and checks), so phones download nothing for it.
 *
 * Cards and questions without an `id` get one assigned, and the id is written
 * back into the YAML file. Ids are what study progress is attached to, so once
 * assigned they must not change — edit the text freely, but keep the id.
 * Courses and chapters carry their id in course.yml / the summary's front matter.
 *
 * The last generated catalog.json is the record of the ids that already shipped
 * (see guard.ts): a build that would drop one of them stops, so an id lost by
 * mistake can never quietly cut a card or chapter off from its history.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { compileCourse, Problems, type Problem } from '../../packages/content-core/src/compile';
import { contentHashText, SNAPSHOT_FORMAT, snapshotContent, type CourseSnapshot } from '../../packages/content-core/src/snapshot';
import { findMovedAcrossCourses, findRemoved, readShipped, type Removed, type Shipped } from '../../packages/content-core/src/guard';
import {
  CATALOG_SCHEMA_VERSION,
  type CatalogData,
  type Chapter,
  type Course,
  type FigureLabels,
  type Flashcard,
  type Question,
} from '../../packages/content-core/src/types';
import { CONTENT_DIR, createImageReader, readContent, rel, ROOT, type PendingWrite } from './files';

const OUT_DIR = path.join(ROOT, 'src', 'catalog', 'generated');
const CATALOG_FILE = path.join(OUT_DIR, 'catalog.json');
const SEED_FILE = path.join(OUT_DIR, 'seed.ts');
const SEED_DIR = path.join(OUT_DIR, 'seed');
/** Version and date the seed snapshots carry: the server publishes the same content as version 1. */
const SEED_VERSION = 1;
const SEED_PUBLISHED_AT = 0;

const LARGE_IMAGE_BYTES = 1.5 * 1024 * 1024;

/** `--allow-removed`: ids of the last build may disappear (they were deleted on purpose). */
const ALLOW_REMOVED_FLAG = '--allow-removed';

/* ------------------------------------------------------------------ */

interface BuildResult {
  data: CatalogData;
  images: string[];
  /** One snapshot per course, in library order. */
  seed: CourseSnapshot[];
  pendingWrites: PendingWrite[];
  problems: Problems;
}

interface BuildOptions {
  allowRemoved: boolean;
}

function sha(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 12);
}

/** The ids of the last build, from the committed catalog.json; null on a first build. */
function loadShipped(problems: Problems): Shipped | null {
  if (!fs.existsSync(CATALOG_FILE)) return null;
  try {
    return readShipped(JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8')));
  } catch {
    problems.warn(CATALOG_FILE, 'could not be read, so ids removed since the last build cannot be checked');
    return null;
  }
}

/* ------------------------------------------------------------------ */

function build({ allowRemoved }: BuildOptions): BuildResult {
  const problems = new Problems();
  const shipped = loadShipped(problems);
  const { courses: read, pendingWrites } = readContent(problems, shipped);
  const image = createImageReader();

  const courses: Course[] = [];
  const chapters: Chapter[] = [];
  const cards: Flashcard[] = [];
  const questions: Question[] = [];
  const figures: Record<string, FigureLabels> = {};
  const images = new Map<string, number | undefined>(); // asset key → bytes
  const courseOrder = new Map<string, number>();
  const seed: CourseSnapshot[] = [];

  for (const { source, order } of read) {
    const compiled = compileCourse(source, { problems, image, describe: (key) => `content/${key}` });
    if (problems.errors.length === 0) {
      const content = snapshotContent(compiled);
      seed.push({
        format: SNAPSHOT_FORMAT,
        schemaVersion: CATALOG_SCHEMA_VERSION,
        courseId: compiled.course.id,
        version: SEED_VERSION,
        publishedAt: SEED_PUBLISHED_AT,
        contentHash: createHash('sha256').update(contentHashText(content)).digest('hex').slice(0, 16),
        ...content,
      });
    }
    courses.push(compiled.course);
    chapters.push(...compiled.chapters);
    cards.push(...compiled.cards);
    questions.push(...compiled.questions);
    Object.assign(figures, compiled.figures);
    for (const [key, meta] of compiled.images) images.set(key, meta.bytes);
    courseOrder.set(source.id, order);
  }

  courses.sort((a, b) => courseOrder.get(a.id)! - courseOrder.get(b.id)! || a.title.localeCompare(b.title, 'fa'));
  seed.sort((a, b) => courses.findIndex((c) => c.id === a.courseId) - courses.findIndex((c) => c.id === b.courseId));

  for (const [key, bytes] of images) {
    if (bytes !== undefined && bytes > LARGE_IMAGE_BYTES) {
      problems.warn(path.join(CONTENT_DIR, key), `image is ${(bytes / 1024 / 1024).toFixed(1)} MB — consider compressing it`);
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

  // Only judge a build that is otherwise complete: a broken file drops its items, which is
  // reported above and must not be mistaken for a deletion.
  if (shipped && problems.errors.length === 0) {
    const removed = findRemoved(shipped, data);
    if (removed.length > 0) {
      if (allowRemoved) problems.warn(CONTENT_DIR, `removed on purpose (${ALLOW_REMOVED_FLAG}): ${removed.map((r) => r.id).join(', ')}`);
      else problems.error(CONTENT_DIR, describeRemoved(removed));
    }
    const moves = new Map<string, string[]>(); // "from → to" → ids
    for (const m of findMovedAcrossCourses(shipped, data)) {
      const key = `"${m.from}" to "${m.to}"`;
      moves.set(key, [...(moves.get(key) ?? []), m.id]);
    }
    for (const [key, ids] of moves) {
      const sample = ids.slice(0, 5).join(', ') + (ids.length > 5 ? ', …' : '');
      problems.warn(CONTENT_DIR, `${ids.length} card(s)/question(s) moved from course ${key} (${sample}); their review history moves with them`);
    }
  }

  return { data, images: [...images.keys()].sort(), seed, pendingWrites, problems };
}

const REMOVED_NOUNS: Record<Removed['kind'], string> = {
  course: 'course',
  chapter: 'chapter',
  card: 'card',
  question: 'question',
};

function describeRemoved(removed: Removed[]): string {
  const lines = removed.map((r) => `      ${REMOVED_NOUNS[r.kind]} ${r.id}${r.label ? `  «${r.label}»` : ''}`);
  return [
    `${removed.length} id(s) of the last build are gone, and the progress stored against them would be cut off:`,
    ...lines,
    '    - A card or question that lost its "id:" line: put the id back (it is in src/catalog/generated/catalog.json and in git).',
    '    - A course or chapter whose "id:" was changed: change it back. Folder names can change freely; ids cannot.',
    `    - Deleted on purpose: run \`yarn content ${ALLOW_REMOVED_FLAG}\`.`,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Output                                                              */
/* ------------------------------------------------------------------ */

function renderCatalog(data: CatalogData): string {
  return `${JSON.stringify(data)}\n`;
}

const seedFileOf = (courseId: string) => path.join(SEED_DIR, `${courseId}.json`);

/** seed.ts: the bundled snapshots in library order, and each image file once, by SHA-256. */
function renderSeed(seed: CourseSnapshot[]): string {
  const fromOut = path.relative(OUT_DIR, CONTENT_DIR).split(path.sep).join('/');
  const files = new Map<string, string>(); // sha256 → asset key
  for (const snapshot of seed) {
    for (const [key, image] of Object.entries(snapshot.images)) if (!files.has(image.sha256)) files.set(image.sha256, key);
  }
  return [
    '// AUTO-GENERATED by scripts/content/build.ts — do not edit. Run `yarn content` instead.',
    '/* eslint-disable */',
    "import type { CourseSnapshot } from '../../../packages/content-core/src/snapshot';",
    '',
    '/** The courses the app ships with, in library order. */',
    'export const seedCourses: CourseSnapshot[] = [',
    ...seed.map((s) => `  require(${JSON.stringify(`./seed/${s.courseId}.json`)}),`),
    '];',
    '',
    '/** Their image files, by SHA-256. */',
    'export const seedImages: Record<string, number> = {',
    ...[...files.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([sha, key]) => `  ${JSON.stringify(sha)}: require(${JSON.stringify(`${fromOut}/${key}`)}),`),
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

const describeProblem = (p: Problem) => `${rel(p.file)}: ${p.message}`;

function report(result: BuildResult) {
  const { problems, data, images } = result;
  for (const w of problems.warnings) console.warn(`  ⚠︎ ${describeProblem(w)}`);
  for (const e of problems.errors) console.error(`  ✖ ${describeProblem(e)}`);
  if (problems.errors.length === 0) {
    console.log(
      `  ✔ ${data.courses.length} courses · ${data.chapters.length} chapters · ${data.cards.length} cards · ` +
        `${data.questions.length} questions · ${images.length} images  (content ${data.contentHash})`,
    );
  } else {
    console.error(`\n  ${problems.errors.length} problem(s) — nothing was generated.`);
  }
}

function runOnce(mode: 'write' | 'check', options: BuildOptions): boolean {
  const result = build(options);
  report(result);
  if (result.problems.errors.length > 0) return false;

  // Every generated file and its content; seed files of courses that no longer exist go away.
  const outputs = new Map<string, string>([
    [CATALOG_FILE, renderCatalog(result.data)],
    [SEED_FILE, renderSeed(result.seed)],
    ...result.seed.map((s): [string, string] => [seedFileOf(s.courseId), `${JSON.stringify(s)}\n`]),
  ]);
  const extra = fs.existsSync(SEED_DIR)
    ? fs.readdirSync(SEED_DIR).map((f) => path.join(SEED_DIR, f)).filter((f) => !outputs.has(f))
    : [];

  if (mode === 'check') {
    const stale: string[] = [];
    if (result.pendingWrites.length > 0) {
      stale.push(...result.pendingWrites.map((w) => `${rel(w.file)} has items without an id`));
    }
    for (const [file, content] of outputs) {
      if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== content) stale.push(rel(file));
    }
    stale.push(...extra.map((f) => `${rel(f)} should not exist`));
    if (stale.length > 0) {
      console.error(`  ✖ generated content is out of date — run \`yarn content\`:\n    ${stale.join('\n    ')}`);
      return false;
    }
    return true;
  }

  for (const { file, doc } of result.pendingWrites) {
    fs.writeFileSync(file, doc.toString({ lineWidth: 0 }));
    console.log(`  ✎ assigned ids in ${rel(file)}`);
  }
  let changed = false;
  for (const [file, content] of outputs) changed = writeIfChanged(file, content) || changed;
  for (const file of extra) {
    fs.rmSync(file);
    changed = true;
  }
  console.log(changed ? '  → src/catalog/generated updated' : '  → src/catalog/generated already up to date');
  return true;
}

function watch(options: BuildOptions) {
  runOnce('write', options);
  console.log(`\n  watching ${rel(CONTENT_DIR)}/ for changes…`);
  let timer: NodeJS.Timeout | undefined;
  fs.watch(CONTENT_DIR, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      console.log(`\n[${new Date().toLocaleTimeString()}] rebuilding…`);
      runOnce('write', options);
    }, 250);
  });
}

const args = new Set(process.argv.slice(2));
const options: BuildOptions = { allowRemoved: args.has(ALLOW_REMOVED_FLAG) };
if (args.has('--watch')) {
  watch(options);
} else {
  const ok = runOnce(args.has('--check') ? 'check' : 'write', options);
  process.exitCode = ok ? 0 : 1;
}
