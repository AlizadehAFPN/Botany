/**
 * Copies the courses in content/ to the server, with the same ids, so the admin panel can
 * take over from the files. Run once per server; running it again replaces the drafts
 * (refused if that would drop anything already published).
 *
 *   tsx scripts/content/import.ts --server <url> --token-file <file> [--publish] [--course <id>]
 *
 *   --server      the Worker, e.g. http://127.0.0.1:8787 or the staging URL
 *   --token-file  file with `ADMIN_TOKEN=…` (server/sync/.dev.vars locally, ~/.config/botany-sync/… otherwise)
 *   --publish     also publish each course as its next version (skipped when nothing changed)
 *   --course      only this course id
 *
 * For every course it checks that the server's copy compiles to exactly what the files
 * compile to, and that the result matches the app's current catalog.json item for item.
 */
import fs from 'node:fs';
import path from 'node:path';

import { compileCourse, Problems, type Problem } from '../../packages/content-core/src/compile';
import { sourceToDraft, type DraftCourse } from '../../packages/content-core/src/draft';
import { readShipped } from '../../packages/content-core/src/guard';
import { buildSnapshot } from '../../packages/content-core/src/publish';
import { contentHashOf, snapshotContent, type CourseSnapshot } from '../../packages/content-core/src/snapshot';
import type { CatalogData } from '../../packages/content-core/src/types';
import { CONTENT_DIR, createImageReader, readContent, rel, ROOT } from './files';
import { adminServer, call, type AdminServer } from './server';

const CATALOG_FILE = path.join(ROOT, 'src', 'catalog', 'generated', 'catalog.json');

interface Options {
  server: AdminServer;
  publish: boolean;
  course: string | null;
}

function parseArgs(argv: string[]): Options {
  const value = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const url = value('--server');
  if (!url) throw new Error('missing --server <url>');
  return { server: adminServer(url, value('--token-file')), publish: argv.includes('--publish'), course: value('--course') ?? null };
}

const describe = (p: Problem) => `${p.file.startsWith('/') ? rel(p.file) : p.file}: ${p.message}`;

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const catalog = JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8')) as CatalogData;

  const problems = new Problems();
  const { courses: read, pendingWrites } = readContent(problems, readShipped(catalog));
  if (pendingWrites.length) problems.error(CONTENT_DIR, 'some cards or questions have no id yet: run `yarn content` first');
  const image = createImageReader();
  const compiled = read.map(({ source, order }) => ({
    source,
    order,
    compiled: compileCourse(source, { problems, image, describe: (key) => `content/${key}` }),
  }));
  for (const e of problems.errors) console.error(`  ✖ ${describe(e)}`);
  if (problems.errors.length) throw new Error('the content files have problems; nothing was sent');

  // Library order exactly as the app shows it today.
  compiled.sort((a, b) => a.order - b.order || a.compiled.course.title.localeCompare(b.compiled.course.title, 'fa'));
  const now = Date.now();

  for (const [position, { source, compiled: reference }] of compiled.entries()) {
    if (options.course && source.id !== options.course) continue;
    console.log(`\n${source.id}  «${reference.course.title}»`);
    const draft = sourceToDraft(source, position, reference.images, now);

    // 1. Image bytes, each stored once under its SHA-256.
    let stored = 0;
    for (const img of draft.images) {
      const bytes = new Uint8Array(fs.readFileSync(path.join(CONTENT_DIR, ...img.key.split('/'))));
      const result = await call<{ stored: boolean }>(options.server, 'PUT', `/admin/v1/blobs/${img.sha256}`, bytes, img.contentType);
      if (result.stored) stored++;
    }
    console.log(`  images: ${draft.images.length} (${stored} uploaded, ${draft.images.length - stored} already there)`);

    // 2. The draft.
    const put = await call<{ counts: Record<string, number> }>(options.server, 'PUT', `/admin/v1/courses/${encodeURIComponent(source.id)}/draft`, draft);
    console.log(`  draft: ${Object.entries(put.counts).map(([k, v]) => `${v} ${k}`).join(' · ')}`);

    // 3. The server's copy must compile to exactly what the files compile to.
    const { draft: back } = await call<{ draft: DraftCourse }>(options.server, 'GET', `/admin/v1/courses/${encodeURIComponent(source.id)}`);
    const versions = await call<{ versions: { version: number; contentHash: string }[] }>(
      options.server,
      'GET',
      `/admin/v1/courses/${encodeURIComponent(source.id)}/versions`,
    );
    const latest = versions.versions[0] ?? null;
    const built = await buildSnapshot(back, { version: (latest?.version ?? 0) + 1, publishedAt: Date.now() });
    for (const w of built.problems.warnings) console.warn(`  ⚠︎ ${describe(w)}`);
    for (const e of built.problems.errors) console.error(`  ✖ ${describe(e)}`);
    if (!built.snapshot) throw new Error(`${source.id}: the server's copy does not compile`);
    const expectedHash = await contentHashOf(snapshotContent(reference));
    if (built.snapshot.contentHash !== expectedHash) {
      throw new Error(`${source.id}: the server's copy compiles differently from the files (${built.snapshot.contentHash} ≠ ${expectedHash})`);
    }
    const mismatch = compareWithCatalog(built.snapshot, catalog);
    if (mismatch) throw new Error(`${source.id}: differs from the app's catalog.json: ${mismatch}`);
    console.log(`  ✔ server copy compiles identically (content ${expectedHash}) and matches catalog.json`);

    // 4. Publish.
    if (!options.publish) continue;
    if (latest && latest.contentHash === built.snapshot.contentHash) {
      console.log(`  = version ${latest.version} already has this content`);
      continue;
    }
    const { version } = await call<{ version: { version: number; snapshotBytes: number } }>(
      options.server,
      'POST',
      `/admin/v1/courses/${encodeURIComponent(source.id)}/versions`,
      { snapshot: built.snapshot, note: 'Imported from content/' },
    );
    console.log(`  ↑ published version ${version.version} (${(version.snapshotBytes / 1024).toFixed(0)} KB)`);
  }
}

/** The course in a snapshot must be item for item what the app ships today in catalog.json. */
function compareWithCatalog(snapshot: CourseSnapshot, catalog: CatalogData): string | null {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const id = snapshot.courseId;
  const course = catalog.courses.find((c) => c.id === id);
  if (!same(course, snapshot.course)) return 'course';
  const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const checks: [string, { id: string }[], Map<string, unknown>][] = [
    ['chapters', snapshot.chapters, byId(catalog.chapters.filter((c) => c.courseId === id))],
    ['cards', snapshot.cards, byId(catalog.cards.filter((c) => c.courseId === id))],
    ['questions', snapshot.questions, byId(catalog.questions.filter((q) => q.courseId === id))],
  ];
  for (const [name, items, expected] of checks) {
    if (items.length !== expected.size) return `${name}: ${items.length} ≠ ${expected.size}`;
    for (const item of items) if (!same(item, expected.get(item.id))) return `${name} ${item.id}`;
  }
  const figureKeys = Object.keys(snapshot.figures);
  for (const key of figureKeys) if (!same(snapshot.figures[key], catalog.figures[key])) return `figure ${key}`;
  return null;
}

main().catch((e: unknown) => {
  console.error(`\n  ✖ ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
});

