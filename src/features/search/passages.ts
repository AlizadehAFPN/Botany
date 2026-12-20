/**
 * The passages of the notes: each chapter's summary cut into the pieces an answer can be —
 * a paragraph, a list item, a callout, a table, a figure — each knowing where it stands in
 * the chapter, so the reader can open at it. Pure; built from the catalog, nothing is stored.
 */
import type { Catalog } from '@/catalog/catalog';
import type { Block, CalloutVariant, ImageRef, Inline } from '@/catalog/types';

/** Where a passage stands in its chapter's summary: a top-level block, a run of them, or one item of a list. */
export interface Target {
  block: number;
  /** The last block of a run (a list with the sentence that leads into it). */
  end?: number;
  /** One item of the list at `block`. */
  item?: number;
}

/** One line of a passage as it is shown: a paragraph or a list item. */
export interface Line {
  runs: Inline[];
  /** The list marker before it: its number, or a bullet. */
  marker?: number | 'bullet';
  /** How deep in nested lists it is. */
  depth: number;
}

export type PassageKind = 'text' | 'list' | 'callout' | 'quote' | 'table' | 'image' | 'code';

export interface Passage {
  chapterId: string;
  target: Target;
  kind: PassageKind;
  variant?: CalloutVariant;
  /** A callout's own title. */
  title?: string;
  /** The section it is in: the nearest headings above it, outermost first. */
  heading: string[];
  /** The sentence that leads into the list this item is part of («… ترکیب پیچیده‌ای است از:»): context, not the passage. */
  lead?: Line;
  lines: Line[];
  image?: ImageRef & { alt: string };
}

const inlineText = (runs: Inline[]) => runs.map((r) => r.text).join('');

export const lineText = (line: Line) => inlineText(line.runs);

/** The lines of some blocks, lists flattened into one line per item. */
function linesOf(blocks: Block[], depth = 0): Line[] {
  const lines: Line[] = [];
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
        lines.push({ runs: block.content.map((r) => ({ ...r, bold: true as const })), depth });
        break;
      case 'paragraph':
        lines.push({ runs: block.content, depth });
        break;
      case 'list':
        block.items.forEach((item, i) => {
          const inner = linesOf(item, depth + 1);
          if (inner.length === 0) return;
          inner[0] = { ...inner[0], marker: block.ordered ? block.start + i : 'bullet', depth };
          lines.push(...inner);
        });
        break;
      case 'quote':
        lines.push(...linesOf(block.children, depth));
        break;
      case 'callout':
        lines.push(...linesOf(block.children, depth));
        break;
      case 'table':
        for (const row of [block.header, ...block.rows]) {
          const runs: Inline[] = [];
          row.forEach((cell, c) => {
            if (c > 0) runs.push({ text: ' · ' });
            runs.push(...(row === block.header ? cell.map((r) => ({ ...r, bold: true as const })) : cell));
          });
          lines.push({ runs, depth });
        }
        break;
      case 'code':
        lines.push({ runs: [{ text: block.text, code: true }], depth });
        break;
      case 'image':
        if (block.alt) lines.push({ runs: [{ text: block.alt }], depth });
        break;
      case 'divider':
        break;
    }
  }
  return lines;
}

/** Words a list item has at most to count as short. */
const SHORT_ITEM = 5;
/** A list whose items are mostly short (names, not sentences) is one passage, not one per item. */
const SHORT_LIST = 0.6;

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Words a sentence that leads into a list has at most; a longer paragraph says something itself. */
const LEAD_WORDS = 14;

/** A short paragraph that ends in a colon leads into the list after it: «نوکلئوپلاسم ترکیب پیچیده‌ای است از:». */
const leadsIn = (block: Block | undefined): block is Extract<Block, { type: 'paragraph' }> =>
  block?.type === 'paragraph' && /[:：]\s*$/.test(inlineText(block.content)) && wordCount(inlineText(block.content)) <= LEAD_WORDS;

/** The passages of one chapter's summary, in reading order. */
export function chapterPassages(chapterId: string, blocks: Block[]): Passage[] {
  const passages: Passage[] = [];
  const heading: string[] = [];
  blocks.forEach((block, i) => {
    const base = { chapterId, heading: heading.filter(Boolean) };
    switch (block.type) {
      case 'heading': {
        // h1 and h2 open a section, h3 a part of one; deeper headings are labels inside the text.
        const depth = block.level <= 2 ? 0 : block.level === 3 ? 1 : -1;
        if (depth < 0) break;
        heading.length = depth;
        heading[depth] = inlineText(block.content).trim();
        break;
      }
      case 'paragraph':
        // A sentence that leads into a list is part of the list's passage.
        if (leadsIn(block) && blocks[i + 1]?.type === 'list') break;
        passages.push({ ...base, target: { block: i }, kind: 'text', lines: linesOf([block]) });
        break;
      case 'list': {
        const items = block.items.map((item) => linesOf(item, 1));
        const shortItems = items.filter((lines) => wordCount(lines.map(lineText).join(' ')) <= SHORT_ITEM).length;
        const previous = blocks[i - 1];
        const lead = leadsIn(previous) ? previous : undefined;
        if (shortItems >= items.length * SHORT_LIST) {
          // A list of names means nothing item by item: it is one passage, with the sentence that leads into it.
          const lines = [...(lead ? linesOf([lead]) : []), ...linesOf([block])];
          const target = lead ? { block: i - 1, end: i } : { block: i };
          passages.push({ ...base, target, kind: 'list', lines });
        } else {
          const context = lead ? linesOf([lead])[0] : undefined;
          block.items.forEach((item, j) => {
            const lines = linesOf(item, 1);
            if (lines.length === 0) return;
            lines[0] = { ...lines[0], marker: block.ordered ? block.start + j : 'bullet', depth: 0 };
            passages.push({ ...base, target: { block: i, item: j }, kind: 'list', lead: context, lines });
          });
        }
        break;
      }
      case 'callout':
        passages.push({ ...base, target: { block: i }, kind: 'callout', variant: block.variant, title: block.title, lines: linesOf(block.children) });
        break;
      case 'quote':
        passages.push({ ...base, target: { block: i }, kind: 'quote', lines: linesOf(block.children) });
        break;
      case 'table':
        passages.push({ ...base, target: { block: i }, kind: 'table', lines: linesOf([block]) });
        break;
      case 'image':
        if (block.alt) {
          const { alt, asset, width, height } = block;
          passages.push({ ...base, target: { block: i }, kind: 'image', lines: linesOf([block]), image: { alt, asset, width, height } });
        }
        break;
      case 'code':
        passages.push({ ...base, target: { block: i }, kind: 'code', lines: linesOf([block]) });
        break;
      case 'divider':
        break;
    }
  });
  return passages;
}

/** A passage repeated this many times or more is a stock line («برای دیدن جزئیات روی شکل بزن…»), not content. */
const STOCK = 3;

/** Every passage of every chapter on the phone, without stock lines. */
export function catalogPassages(catalog: Catalog): Passage[] {
  const passages = catalog.allChapterIds().flatMap((id) => {
    const chapter = catalog.chapter(id);
    return chapter ? chapterPassages(id, chapter.summary) : [];
  });
  const key = (p: Passage) => (p.kind === 'text' ? p.lines.map(lineText).join('\n').trim() : '');
  const seen = new Map<string, number>();
  for (const p of passages) {
    const k = key(p);
    if (k) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  return passages.filter((p) => (seen.get(key(p)) ?? 0) < STOCK);
}

/** A target written into a route: "12", "12.3" (item 3 of block 12) or "11-12" (blocks 11 to 12). */
export function encodeTarget(target: Target): string {
  if (target.item !== undefined) return `${target.block}.${target.item}`;
  if (target.end !== undefined && target.end !== target.block) return `${target.block}-${target.end}`;
  return String(target.block);
}

export function decodeTarget(value: string | undefined): Target | undefined {
  const match = /^(\d+)(?:\.(\d+)|-(\d+))?$/.exec(value ?? '');
  if (!match) return undefined;
  const block = Number(match[1]);
  if (match[2] !== undefined) return { block, item: Number(match[2]) };
  if (match[3] !== undefined && Number(match[3]) > block) return { block, end: Number(match[3]) };
  return { block };
}
