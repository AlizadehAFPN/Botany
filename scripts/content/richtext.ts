/** Plain-text helpers for compiled rich text (no Markdown parser needed, so tests can load them). */
import type { Block, RichText } from '../../src/catalog/types';

/** Plain text of a rich text value — used for matching, search and auto-quiz eligibility. */
export function plainText(blocks: RichText): string {
  const parts: string[] = [];
  const walk = (list: Block[]) => {
    for (const b of list) {
      switch (b.type) {
        case 'heading':
        case 'paragraph':
          parts.push(b.content.map((i) => i.text).join(''));
          break;
        case 'list':
          b.items.forEach(walk);
          break;
        case 'quote':
        case 'callout':
          if (b.type === 'callout' && b.title) parts.push(b.title);
          walk(b.children);
          break;
        case 'code':
          parts.push(b.text);
          break;
        case 'table':
          parts.push(...b.header.map((c) => c.map((i) => i.text).join('')));
          b.rows.forEach((row) => parts.push(...row.map((c) => c.map((i) => i.text).join(''))));
          break;
        case 'image':
          if (b.alt) parts.push(b.alt);
          break;
        case 'divider':
          break;
      }
    }
  };
  walk(blocks);
  return parts.join('\n').trim();
}

export function hasImage(blocks: RichText): boolean {
  return blocks.some((b) => {
    if (b.type === 'image') return true;
    if (b.type === 'list') return b.items.some(hasImage);
    if (b.type === 'quote' || b.type === 'callout') return hasImage(b.children);
    return false;
  });
}
