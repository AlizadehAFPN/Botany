/** How long a lesson takes to read, estimated from how much text it has. */
import type { Block, Inline } from '@/catalog/types';

/** Study reading, slower than leisure reading: the text is dense and has terms to stop at. */
const WORDS_PER_MINUTE = 170;
/** A figure or a table is looked at, not read. */
const SECONDS_PER_FIGURE = 20;

const words = (content: Inline[]) =>
  content
    .map((run) => run.text)
    .join('')
    .split(/\s+/)
    .filter(Boolean).length;

function measure(blocks: Block[]): { words: number; figures: number } {
  let total = 0;
  let figures = 0;
  const add = (m: { words: number; figures: number }) => {
    total += m.words;
    figures += m.figures;
  };
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
      case 'paragraph':
        total += words(block.content);
        break;
      case 'list':
        block.items.forEach((item) => add(measure(item)));
        break;
      case 'quote':
      case 'callout':
        add(measure(block.children));
        break;
      case 'table':
        total += [block.header, ...block.rows].flat().reduce((n, cell) => n + words(cell), 0);
        figures++;
        break;
      case 'code':
        total += block.text.split(/\s+/).filter(Boolean).length;
        break;
      case 'image':
        figures++;
        break;
      case 'divider':
        break;
    }
  }
  return { words: total, figures };
}

/** Whole minutes to read these blocks (at least 1), or 0 when there is nothing to read. */
export function readingMinutes(blocks: Block[]): number {
  const m = measure(blocks);
  if (m.words === 0 && m.figures === 0) return 0;
  return Math.max(1, Math.round(m.words / WORDS_PER_MINUTE + (m.figures * SECONDS_PER_FIGURE) / 60));
}
