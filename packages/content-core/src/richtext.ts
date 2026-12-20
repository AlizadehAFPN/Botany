/** Plain-text helpers for compiled rich text (no Markdown parser needed, so tests can load them). */
import type { Block, CalloutVariant, Inline, RichText } from './types';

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

/** The Persian keyword of each callout, as the content files write it (`> [!تعریف] …`). */
const CALLOUT_WORDS: Record<CalloutVariant, string> = {
  note: 'نکته',
  tip: 'ترفند',
  warning: 'هشدار',
  important: 'مهم',
  definition: 'تعریف',
  example: 'مثال',
  lecture: 'جزوه',
};

/**
 * Markdown of a rich text value, close to what its content file said: for a reader that only
 * takes text, such as the language model that answers questions about a chapter.
 * `describeImage` says what an image shows; by default its caption.
 */
export function richTextToMarkdown(blocks: RichText, describeImage?: (image: Extract<Block, { type: 'image' }>) => string): string {
  const image = describeImage ?? ((b) => (b.alt ? `[شکل: ${b.alt}]` : '[شکل]'));
  const inline = (content: Inline[]) => content.map(inlineMarkdown).join('');
  const cell = (content: Inline[]) => inline(content).replace(/\|/g, '\\|').replace(/\n/g, ' ');

  const block = (b: Block): string => {
    switch (b.type) {
      case 'heading':
        return `${'#'.repeat(b.level)} ${inline(b.content)}`;
      case 'paragraph':
        return inline(b.content);
      case 'list':
        return b.items
          .map((item, i) => {
            const marker = b.ordered ? `${b.start + i}. ` : '- ';
            const body = many(item).split('\n');
            return marker + body.map((line, j) => (j === 0 || !line ? line : ' '.repeat(marker.length) + line)).join('\n');
          })
          .join('\n');
      case 'quote':
        return quoted(many(b.children));
      case 'callout':
        return quoted(`[!${CALLOUT_WORDS[b.variant]}]${b.title ? ` ${b.title}` : ''}\n${many(b.children)}`);
      case 'image':
        return image(b);
      case 'code':
        return `\`\`\`\n${b.text}\n\`\`\``;
      case 'table': {
        const row = (cells: Inline[][]) => `| ${cells.map(cell).join(' | ')} |`;
        const rule = `| ${b.header.map(() => '---').join(' | ')} |`;
        return [row(b.header), rule, ...b.rows.map(row)].join('\n');
      }
      case 'divider':
        return '---';
    }
  };
  const many = (list: Block[]): string => list.map(block).filter(Boolean).join('\n\n');
  return many(blocks).trim();

  function quoted(text: string): string {
    return text
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n');
  }
}

function inlineMarkdown(i: Inline): string {
  if (!i.text) return '';
  if (i.code) return `\`${i.text}\``;
  // Markers go inside the run's own spaces: "**word** " is bold, "** word**" is not.
  const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(i.text)!;
  if (!core) return i.text;
  let text = core;
  if (i.bold) text = `**${text}**`;
  if (i.italic) text = `*${text}*`;
  if (i.strike) text = `~~${text}~~`;
  if (i.href) text = `[${text}](${i.href})`;
  return lead + text + trail;
}

export function hasImage(blocks: RichText): boolean {
  return blocks.some((b) => {
    if (b.type === 'image') return true;
    if (b.type === 'list') return b.items.some(hasImage);
    if (b.type === 'quote' || b.type === 'callout') return hasImage(b.children);
    return false;
  });
}
