/**
 * Text direction helpers. The app layout is right-to-left, but content may be
 * Persian, English or mixed. Each paragraph takes the direction of the script most
 * of its letters are written in, so a Persian sentence that happens to start with
 * an English term (DNA, TEM, …) still reads right-to-left. Text in parentheses is
 * left out of the count: it is usually a glossary term, as in
 * «فضای بین‌سلولی (intercellular space)».
 */
import { I18nManager, type TextStyle, type ViewStyle } from 'react-native';

export type Direction = 'rtl' | 'ltr';

const RTL_CHAR = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const LTR_CHAR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/;

export const appDirection: Direction = I18nManager.isRTL ? 'rtl' : 'ltr';

/**
 * Direction of the script most letters are written in, not counting text in
 * parentheses (unless that is all there is). A tie goes to the first letter's
 * script; text with no letters at all (digits, symbols) gets `fallback`.
 *
 * Text inside a directional isolate (U+2066 to U+2068 … U+2069) never counts: the
 * content marks formulas and symbols in Persian sentences that way, as in
 * «یون ⁦S²⁻⁩ هجده الکترون دارد», and they must not turn the sentence around.
 * A line that is nothing but isolates (a formula on its own) gets `fallback`.
 */
export function detectDirection(text: string, fallback: Direction = appDirection): Direction {
  const open = withoutIsolates(text);
  if (open !== text && !hasLetter(open)) return fallback;
  const outside = withoutParentheses(open);
  if (outside !== open && hasLetter(outside)) return countDirection(outside, fallback);
  return countDirection(open, fallback);
}

const ISOLATE = /[⁦-⁨][^⁦-⁩]*(?:⁩|$)/g;

function withoutIsolates(text: string): string {
  return text.replace(ISOLATE, ' ');
}

const PARENTHESIZED = /\([^()]*\)/g;

function withoutParentheses(text: string): string {
  let out = text;
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out.replace(PARENTHESIZED, ' ');
  }
  return out;
}

function hasLetter(text: string): boolean {
  for (const ch of text) if (RTL_CHAR.test(ch) || LTR_CHAR.test(ch)) return true;
  return false;
}

function countDirection(text: string, fallback: Direction): Direction {
  let rtl = 0;
  let ltr = 0;
  let first: Direction | null = null;
  for (const ch of text) {
    if (RTL_CHAR.test(ch)) {
      rtl++;
      first ??= 'rtl';
    } else if (LTR_CHAR.test(ch)) {
      ltr++;
      first ??= 'ltr';
    }
  }
  if (rtl !== ltr) return rtl > ltr ? 'rtl' : 'ltr';
  return first ?? fallback;
}

/** Lays out a container (and its children) in the given direction. */
export function containerDirection(dir: Direction): ViewStyle {
  return { direction: dir };
}

/**
 * Starts text at the beginning of its own direction. Within a container laid out
 * with `containerDirection(dir)`, `textAlign: 'left'` means "start" because
 * React Native mirrors left/right alignment in RTL layouts.
 */
export function textDirection(dir: Direction): TextStyle {
  return { writingDirection: dir, textAlign: 'left' };
}

const PARENTHESIZED_TERM = /\(([A-Za-z][A-Za-z0-9.\- ]*)\)/g;

/**
 * Joins the words of an English term in parentheses with non-breaking spaces, so
 * «غشای پلاسمایی (plasma membrane)» never wraps between "plasma" and "membrane" —
 * in a right-to-left line that split puts each half and parenthesis on a different line.
 */
export function keepTermsTogether(text: string): string {
  return text.replace(PARENTHESIZED_TERM, (term) => term.replace(/ /g, '\u00A0'));
}
