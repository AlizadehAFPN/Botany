/**
 * Editing a flashcard's question from the app.
 *
 * The app shows the question's text as Markdown, the way the panel writes it, without its
 * pictures: those stay where they are. The server compiles the edited text with the same
 * compiler as publishing, puts the pictures back, writes the new Markdown into the course draft
 * and publishes the latest version again with only this card changed. The app makes the same
 * change to the copy it has, so the edit shows at once.
 *
 * A question is offered for editing only when its text can be written as Markdown that compiles
 * back to exactly the same thing, so opening and saving it never changes what was not touched.
 */
import { Lexer, type Token, type Tokens } from 'marked';

import { compileMarkdown } from './markdown';
import type { Block, Inline, RichText } from './types';

/** Longest question text the app may send, in characters. */
export const MAX_QUESTION_TEXT = 4000;

type ImageBlock = Extract<Block, { type: 'image' }>;

/** Why a text cannot be a question: nothing in it, too long, a picture in it, or a form the app does not write (heading, table…). */
export type QuestionTextError = 'empty' | 'too_long' | 'image' | 'unsupported';

export type CompiledQuestion = { ok: true; blocks: RichText } | { ok: false; error: QuestionTextError };

/** The pictures before a question's text, the text, and the pictures after it; null when a picture sits inside the text. */
function splitFront(front: RichText): { before: ImageBlock[]; text: Block[]; after: ImageBlock[] } | null {
  let start = 0;
  while (start < front.length && front[start].type === 'image') start++;
  let end = front.length;
  while (end > start && front[end - 1].type === 'image') end--;
  const text = front.slice(start, end);
  if (text.some((b) => b.type === 'image')) return null;
  return { before: front.slice(0, start) as ImageBlock[], text, after: front.slice(end) as ImageBlock[] };
}

/**
 * The question's text as Markdown, without its pictures; null when the app cannot edit it
 * exactly (it has no text, a picture inside the text, or formatting Markdown cannot say back).
 */
export function questionMarkdown(front: RichText): string | null {
  const parts = splitFront(front);
  if (!parts || parts.text.length === 0) return null;
  const markdown = blocksMarkdown(parts.text, '');
  if (markdown === null) return null;
  const again = compileQuestion(markdown);
  return again.ok && sameRichText(again.blocks, parts.text) ? markdown : null;
}

/** Compiles edited question text exactly as publishing would. Pictures and block forms other than paragraphs and lists are refused. */
export function compileQuestion(text: string): CompiledQuestion {
  const source = text.replace(/\r\n?/g, '\n').trim();
  if (!source) return { ok: false, error: 'empty' };
  if (source.length > MAX_QUESTION_TEXT) return { ok: false, error: 'too_long' };
  let image = false;
  let warned = false;
  let blocks: RichText;
  try {
    blocks = compileMarkdown(source, {
      resolveImage: () => {
        image = true;
        throw new Error('no pictures in question text');
      },
      warn: () => {
        warned = true;
      },
    });
  } catch {
    return { ok: false, error: image ? 'image' : 'unsupported' };
  }
  if (warned || !blocks.every(isTextBlock)) return { ok: false, error: 'unsupported' };
  if (blocks.length === 0) return { ok: false, error: 'empty' };
  return { ok: true, blocks };
}

/** The question with its text replaced and its pictures where they were. */
export function withQuestionText(front: RichText, text: RichText): RichText {
  const parts = splitFront(front);
  if (!parts) throw new Error('a picture sits inside the question text');
  return [...parts.before, ...text, ...parts.after];
}

/**
 * The card's Markdown (as the draft keeps it) with its text replaced by `text`, keeping the
 * pictures written before and after the text; null when a picture sits inside the text.
 */
export function sourceWithQuestionText(source: string, text: string): string | null {
  type Piece = { image: string } | { text: true };
  const pieces: Piece[] = [];
  for (const token of new Lexer({ gfm: true }).lex(source.replace(/\r\n?/g, '\n'))) {
    if (token.type === 'space') continue;
    if (token.type !== 'paragraph') {
      pieces.push({ text: true });
      continue;
    }
    for (const inline of (token as Tokens.Paragraph).tokens) {
      if (inline.type === 'image') pieces.push({ image: inline.raw.trim() });
      else if (!isBlank(inline)) pieces.push({ text: true });
    }
  }
  const first = pieces.findIndex((p) => 'text' in p);
  const last = pieces.length - 1 - [...pieces].reverse().findIndex((p) => 'text' in p);
  const images = (list: Piece[]) => list.map((p) => ('image' in p ? p.image : ''));
  if (first === -1) return [...images(pieces), text.trim()].join('\n\n');
  if (pieces.slice(first, last + 1).some((p) => 'image' in p)) return null;
  return [...images(pieces.slice(0, first)), text.trim(), ...images(pieces.slice(last + 1))].join('\n\n');
}

/** Equal rich text, whatever order each object's keys were written in. */
export function sameRichText(a: RichText, b: RichText): boolean {
  return canonical(a) === canonical(b);
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function isTextBlock(block: Block): boolean {
  if (block.type === 'paragraph') return true;
  return block.type === 'list' && block.items.every((item) => item.every(isTextBlock));
}

function isBlank(token: Token): boolean {
  return (token.type === 'text' || token.type === 'br') && !token.raw.trim();
}

// ── Rich text → Markdown ──────────────────────────────────────────────────────

/** Markdown of paragraphs and lists; null for anything else. `indent` starts every line but the first. */
function blocksMarkdown(blocks: Block[], indent: string): string | null {
  const out: string[] = [];
  for (const block of blocks) {
    const md = blockMarkdown(block, indent);
    if (md === null) return null;
    out.push(md);
  }
  return out.join(`\n\n${indent}`);
}

function blockMarkdown(block: Block, indent: string): string | null {
  if (block.type === 'paragraph') {
    const text = inlinesMarkdown(block.content);
    return text === null ? null : text.split('\n').map(escapeLineStart).join(`\n${indent}`);
  }
  if (block.type === 'list') {
    const items: string[] = [];
    for (const [i, item] of block.items.entries()) {
      const marker = block.ordered ? `${block.start + i}. ` : '- ';
      const body = blocksMarkdown(item, indent + ' '.repeat(marker.length));
      if (body === null || body === '') return null;
      items.push(marker + body);
    }
    return items.join(`\n${indent}`);
  }
  return null;
}

/** Characters that start or end Markdown formatting inside a line. */
const INLINE_SPECIAL = /[\\`*_[\]<~]/g;

/** A backslash before what would otherwise start a heading, quote, list or rule at the start of a line. */
function escapeLineStart(line: string): string {
  if (/^[#>+=-]/.test(line)) return `\\${line}`;
  return line.replace(/^(\d{1,9})([.)])/, '$1\\$2');
}

type StyleKey = 'href' | 'strike' | 'bold' | 'italic' | 'code';
const STYLE_ORDER: readonly StyleKey[] = ['href', 'strike', 'bold', 'italic', 'code'];

/** Inline runs as Markdown: runs that share a style are wrapped together, outermost style first. */
function inlinesMarkdown(runs: Inline[]): string | null {
  return styled(runs, 0);
}

function styled(runs: Inline[], level: number): string | null {
  if (level === STYLE_ORDER.length) return runs.map((r) => escapeText(r.text)).join('');
  const key = STYLE_ORDER[level];
  let out = '';
  for (const group of groupsBy(runs, (r) => r[key])) {
    const value = group[0][key];
    if (value === undefined) {
      const inner = styled(group, level + 1);
      if (inner === null) return null;
      out += inner;
      continue;
    }
    let inner: string | null;
    if (key === 'code') {
      const text = group.map((r) => r.text).join('');
      if (text.includes('`') || text.includes('\n')) return null;
      inner = text;
    } else {
      inner = styled(group, level + 1);
    }
    if (inner === null) return null;
    out += wrap(inner, key, value);
  }
  return out;
}

/** Wraps a styled run in its Markdown, leaving its outer spaces outside the markers. */
function wrap(inner: string, key: StyleKey, value: string | true): string {
  const lead = /^\s*/.exec(inner)![0];
  const trail = key === 'code' ? '' : /\s*$/.exec(inner.slice(lead.length))![0];
  const core = key === 'code' ? inner : inner.slice(lead.length, inner.length - trail.length);
  if (!core) return inner;
  switch (key) {
    case 'href':
      return `${lead}[${core}](${hrefMarkdown(value as string)})${trail}`;
    case 'strike':
      return `${lead}~~${core}~~${trail}`;
    case 'bold':
      return `${lead}**${core}**${trail}`;
    case 'italic':
      return `${lead}*${core}*${trail}`;
    case 'code':
      return `\`${core}\``;
  }
}

function hrefMarkdown(href: string): string {
  return /[\s()<>]/.test(href) ? `<${href.replace(/[<>]/g, (c) => encodeURIComponent(c))}>` : href;
}

function escapeText(text: string): string {
  return text.replace(INLINE_SPECIAL, '\\$&').replace(/\n/g, '\\\n');
}

function groupsBy<T, K>(items: T[], key: (item: T) => K): T[][] {
  const groups: T[][] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (last && key(last[0]) === key(item)) last.push(item);
    else groups.push([item]);
  }
  return groups;
}
