/**
 * Markdown → RichText (Block[]) compiler, used only at content build time.
 *
 * Supported: headings, paragraphs, bold/italic/strike/code, links, ordered and
 * unordered lists (nested), block quotes, callouts (`> [!تعریف] title`), images,
 * code blocks, tables, horizontal rules. Anything else is reported as a warning.
 */
import { Lexer, type Token, type Tokens } from 'marked';

import type { Block, CalloutVariant, ImageRef, Inline, RichText, TableAlign } from '../../src/catalog/types';

export interface MarkdownContext {
  /** Resolves an image path written in the Markdown to a bundled image. Throws on a missing file. */
  resolveImage: (src: string) => ImageRef;
  warn: (message: string) => void;
}

/** Callout keywords accepted after `> [!…]`, in English (GitHub style) or Persian. */
const CALLOUT_ALIASES: Record<string, CalloutVariant> = {
  note: 'note',
  'نکته': 'note',
  info: 'note',
  tip: 'tip',
  'ترفند': 'tip',
  'راهنما': 'tip',
  warning: 'warning',
  caution: 'warning',
  'هشدار': 'warning',
  'توجه': 'warning',
  important: 'important',
  'مهم': 'important',
  definition: 'definition',
  'تعریف': 'definition',
  example: 'example',
  'مثال': 'example',
  lecture: 'lecture',
  'جزوه': 'lecture',
};

const CALLOUT_RE = /^\[!([^\]\n]+)\][ \t]*([^\n]*)\n?/;

type InlineStyle = Omit<Inline, 'text'>;
type Segment = { kind: 'inline'; inline: Inline } | { kind: 'image'; block: Extract<Block, { type: 'image' }> };

export function compileMarkdown(source: string, ctx: MarkdownContext): RichText {
  const tokens = new Lexer({ gfm: true }).lex(source.replace(/\r\n?/g, '\n'));
  return compileBlocks(tokens, ctx);
}

function compileBlocks(tokens: Token[], ctx: MarkdownContext): Block[] {
  const blocks: Block[] = [];
  for (const token of tokens) {
    switch (token.type) {
      case 'space':
        break;
      case 'heading': {
        const t = token as Tokens.Heading;
        const level = Math.min(Math.max(t.depth, 1), 4) as 1 | 2 | 3 | 4;
        blocks.push({ type: 'heading', level, content: inlinesOnly(t.tokens, ctx) });
        break;
      }
      case 'paragraph':
        blocks.push(...paragraphs((token as Tokens.Paragraph).tokens, ctx));
        break;
      case 'text': {
        // Block-level text appears inside tight list items.
        const t = token as Tokens.Text;
        blocks.push(...paragraphs(t.tokens ?? [{ type: 'text', raw: t.raw, text: t.text }], ctx));
        break;
      }
      case 'list': {
        const t = token as Tokens.List;
        const start = typeof t.start === 'number' ? t.start : 1;
        blocks.push({
          type: 'list',
          ordered: t.ordered,
          start,
          items: t.items.map((item) => compileBlocks(item.tokens, ctx)),
        });
        break;
      }
      case 'blockquote':
        blocks.push(quoteOrCallout(token as Tokens.Blockquote, ctx));
        break;
      case 'code':
        blocks.push({ type: 'code', text: (token as Tokens.Code).text });
        break;
      case 'table': {
        const t = token as Tokens.Table;
        blocks.push({
          type: 'table',
          align: t.align.map((a): TableAlign => a ?? null),
          header: t.header.map((cell) => inlinesOnly(cell.tokens, ctx)),
          rows: t.rows.map((row) => row.map((cell) => inlinesOnly(cell.tokens, ctx))),
        });
        break;
      }
      case 'hr':
        blocks.push({ type: 'divider' });
        break;
      case 'html':
        ctx.warn(`HTML is not supported and was skipped: ${truncate(token.raw)}`);
        break;
      default:
        ctx.warn(`Unsupported Markdown element "${token.type}" was skipped.`);
    }
  }
  return blocks;
}

function quoteOrCallout(token: Tokens.Blockquote, ctx: MarkdownContext): Block {
  const match = CALLOUT_RE.exec(token.text);
  if (!match) {
    return { type: 'quote', children: compileBlocks(token.tokens, ctx) };
  }
  const keyword = match[1].trim().toLowerCase();
  const variant = CALLOUT_ALIASES[keyword];
  if (!variant) {
    ctx.warn(
      `Unknown callout "[!${match[1]}]" — use one of: ${Object.keys(CALLOUT_ALIASES).join(', ')}. Rendered as "note".`,
    );
  }
  const title = match[2].trim() || undefined;
  const body = token.text.slice(match[0].length);
  return { type: 'callout', variant: variant ?? 'note', title, children: compileMarkdown(body, ctx) };
}

/** Builds paragraph blocks, splitting out images into their own blocks. */
function paragraphs(tokens: Token[], ctx: MarkdownContext): Block[] {
  const out: Block[] = [];
  let current: Inline[] = [];
  const flush = () => {
    const content = trimInlines(current);
    if (content.length > 0) out.push({ type: 'paragraph', content });
    current = [];
  };
  for (const segment of segments(tokens, {}, ctx)) {
    if (segment.kind === 'image') {
      flush();
      out.push(segment.block);
    } else {
      current.push(segment.inline);
    }
  }
  flush();
  return out;
}

/** Inline content where images are not allowed (headings, table cells). */
function inlinesOnly(tokens: Token[], ctx: MarkdownContext): Inline[] {
  const inlines: Inline[] = [];
  for (const segment of segments(tokens, {}, ctx)) {
    if (segment.kind === 'image') {
      ctx.warn(`Images inside headings or table cells are not supported: ${segment.block.asset}`);
    } else {
      inlines.push(segment.inline);
    }
  }
  return trimInlines(inlines);
}

function segments(tokens: Token[], style: InlineStyle, ctx: MarkdownContext): Segment[] {
  const out: Segment[] = [];
  const text = (value: string, extra: InlineStyle = {}) => {
    if (value) out.push({ kind: 'inline', inline: { text: value, ...style, ...extra } });
  };
  for (const token of tokens) {
    switch (token.type) {
      case 'text': {
        const t = token as Tokens.Text;
        if (t.tokens && t.tokens.length > 0) out.push(...segments(t.tokens, style, ctx));
        else text(t.text.replace(/\n/g, ' '));
        break;
      }
      case 'escape':
        text((token as Tokens.Escape).text);
        break;
      case 'strong':
        out.push(...segments((token as Tokens.Strong).tokens, { ...style, bold: true }, ctx));
        break;
      case 'em':
        out.push(...segments((token as Tokens.Em).tokens, { ...style, italic: true }, ctx));
        break;
      case 'del':
        out.push(...segments((token as Tokens.Del).tokens, { ...style, strike: true }, ctx));
        break;
      case 'codespan':
        text((token as Tokens.Codespan).text, { code: true });
        break;
      case 'br':
        text('\n');
        break;
      case 'link': {
        const t = token as Tokens.Link;
        out.push(...segments(t.tokens, { ...style, href: t.href }, ctx));
        break;
      }
      case 'image': {
        const t = token as Tokens.Image;
        const ref = ctx.resolveImage(t.href);
        out.push({ kind: 'image', block: { type: 'image', alt: t.text, ...ref } });
        break;
      }
      case 'html':
        ctx.warn(`Inline HTML is not supported and was skipped: ${truncate(token.raw)}`);
        break;
      default:
        text(token.raw);
    }
  }
  return out;
}

/** Merges adjacent runs with identical formatting and trims outer whitespace. */
function trimInlines(inlines: Inline[]): Inline[] {
  const merged: Inline[] = [];
  for (const inline of inlines) {
    const prev = merged[merged.length - 1];
    if (prev && sameStyle(prev, inline)) prev.text += inline.text;
    else merged.push({ ...inline });
  }
  if (merged.length > 0) {
    merged[0].text = merged[0].text.replace(/^\s+/, '');
    const last = merged[merged.length - 1];
    last.text = last.text.replace(/\s+$/, '');
  }
  return merged.filter((i) => i.text.length > 0);
}

function sameStyle(a: Inline, b: Inline): boolean {
  return a.bold === b.bold && a.italic === b.italic && a.code === b.code && a.strike === b.strike && a.href === b.href;
}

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

function truncate(s: string, n = 60): string {
  const oneLine = s.replace(/\s+/g, ' ').trim();
  return oneLine.length > n ? `${oneLine.slice(0, n)}…` : oneLine;
}
