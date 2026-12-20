/** Plain helpers of the ask feature, kept apart from React and the Markdown parser so they can be tested. */
import type { AskErrorKind, AskTurn } from './api';

/** One question and its answer. */
export interface Exchange {
  id: string;
  question: string;
  /** The answer so far, as Markdown. */
  answer: string;
  /** `waiting`: sent, nothing back yet. `writing`: the answer is arriving. */
  status: 'waiting' | 'writing' | 'done' | 'stopped' | 'failed';
  error?: AskErrorKind;
  /** The answer stopped at the length limit. */
  cut?: boolean;
}

/** The server takes questions up to this long (server/sync/src/ask.ts). */
export const MAX_QUESTION = 2_000;
/** Earlier answers are sent at most this long, so notes and history stay within what the server reads at once. */
const MAX_ANSWER = 6_000;
/** Earlier questions and answers sent with a new question: enough to follow a conversation. */
const HISTORY_EXCHANGES = 5;

export const isBusy = (exchange: Exchange | undefined) => exchange?.status === 'waiting' || exchange?.status === 'writing';

/** The conversation as the model reads it: answered exchanges only, the newest last, then the new question. */
export function turnsFor(exchanges: Exchange[], question: string): AskTurn[] {
  const answered = exchanges.filter((e) => e.answer.trim() && (e.status === 'done' || e.status === 'stopped'));
  return [
    ...answered.slice(-HISTORY_EXCHANGES).flatMap((e): AskTurn[] => [
      { role: 'user', content: e.question.slice(0, MAX_QUESTION) },
      { role: 'assistant', content: e.answer.slice(0, MAX_ANSWER) },
    ]),
    { role: 'user', content: question.slice(0, MAX_QUESTION) },
  ];
}

/**
 * An answer made ready to show: Persian letters for their Arabic look-alikes, formulas without
 * LaTeX dollar signs, line breaks for the HTML ones, and no images (an answer has none to show).
 */
export function cleanAnswer(text: string): string {
  return text
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\$\$([^$]+)\$\$/g, '$1')
    .replace(/\$([^$\n]+)\$/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
}

/** An answer still being written, with its open bold or code mark closed for now, so it shows as it will end up. */
export function closeOpenMarks(text: string): string {
  let closed = text;
  if ((closed.match(/\*\*/g)?.length ?? 0) % 2 === 1) {
    // Opened with nothing in it yet: left out until its first word arrives.
    closed = /\*\*\s*$/.test(closed) ? closed.replace(/\s*\*\*\s*$/, '') : `${closed.replace(/\s+$/, '')}**`;
  }
  if ((closed.match(/`/g)?.length ?? 0) % 2 === 1) closed += '`';
  return closed;
}

/** When the server's free daily allowance comes back: midnight UTC, as a time on this phone's clock. */
export function allowanceReturnsAt(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

export function clockTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
