/**
 * Asks the server a question about the notes (server/sync/src/ask.ts) and reads the answer
 * while it is being written. Never put the sync code or the notes in an error message or log.
 */
import { fetch } from 'expo/fetch';

import { SYNC_URL } from '@/features/sync/config';

/** Why a question got no (whole) answer. `limit`: the server's free allowance for today is used up. */
export type AskErrorKind = 'offline' | 'invalid_code' | 'limit' | 'server' | 'broken';

export class AskError extends Error {
  constructor(readonly kind: AskErrorKind) {
    super(`Asking failed: ${kind}`);
    this.name = 'AskError';
  }
}

export interface AskTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AskRequest {
  /** What is open, in words; empty when the question is not about a page (see context.ts). */
  page: string;
  /** That page's notes as Markdown. */
  notes: string;
  /** Other places in the notes the question is about. */
  related: string;
  /** The conversation so far, ending with the new question. */
  messages: AskTurn[];
}

/** How long to wait for the answer to start, and then for each next piece of it. */
const START_TIMEOUT_MS = 45_000;
const PIECE_TIMEOUT_MS = 30_000;

/**
 * Sends the question; `onText` gets each new piece of the answer as it arrives.
 * Resolves when the answer is complete (`cut`: it stopped at the length limit).
 * When `signal` aborts, rejects with the abort's own error, not an AskError.
 */
export async function askQuestion(
  code: string,
  request: AskRequest,
  { signal, onText }: { signal: AbortSignal; onText: (piece: string) => void },
): Promise<{ cut: boolean }> {
  // One controller for the caller's stop and for the timeouts.
  const controller = new AbortController();
  let timedOut = false;
  let timer = setTimeout(() => ((timedOut = true), controller.abort()), START_TIMEOUT_MS);
  const restartTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => ((timedOut = true), controller.abort()), PIECE_TIMEOUT_MS);
  };
  const stop = () => controller.abort();
  signal.addEventListener('abort', stop);
  const failed = (kind: AskErrorKind) => (signal.aborted ? signal.reason ?? new Error('aborted') : new AskError(timedOut ? 'broken' : kind));

  try {
    let response;
    try {
      response = await fetch(`${SYNC_URL}/v1/ask`, {
        method: 'POST',
        headers: { Accept: 'application/x-ndjson', 'Content-Type': 'application/json', Authorization: `Bearer ${code}` },
        body: JSON.stringify(request),
        signal: controller.signal,
      });
    } catch {
      throw failed(timedOut ? 'broken' : 'offline');
    }
    if (response.status === 401 || response.status === 403) throw new AskError('invalid_code');
    if (response.status === 429) throw new AskError('limit');
    if (!response.ok || !response.body) throw new AskError('server');

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = '';
    let end: { cut: boolean } | null = null;
    try {
      for (;;) {
        restartTimer();
        const { value, done } = await reader.read();
        if (done) break;
        pending += value;
        const lines = pending.split('\n');
        pending = lines.pop() ?? '';
        for (const line of lines) {
          const event = parseLine(line);
          if (event?.text) onText(event.text);
          if (event?.done) end = { cut: !!event.cut };
        }
      }
    } catch {
      throw failed('broken');
    }
    if (!end) throw failed('broken');
    return end;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

function parseLine(line: string): { text?: string; done?: boolean; cut?: boolean } | null {
  if (!line.trim()) return null;
  try {
    const value: unknown = JSON.parse(line);
    return typeof value === 'object' && value !== null ? (value as { text?: string; done?: boolean; cut?: boolean }) : null;
  } catch {
    return null;
  }
}
