/**
 * The server calls for editing content from the app (server/sync/src/editor.ts): whether this
 * sync code may edit, and saving a flashcard's question. Never put the sync code in an error
 * message or log.
 */
import type { RichText } from '@/catalog/types';
import { SYNC_URL } from '@/features/sync/config';

import type { QuestionTextError } from '../../../packages/content-core/src/question';

/**
 * Why a save failed. `card_changed`: the question on the server is not the one this phone
 * showed (a sync brings the new one); `not_editable`: the app cannot write this card back
 * exactly; `bad_text`: the server refused the text (see `reason`).
 */
export type EditErrorKind = 'offline' | 'invalid_code' | 'not_editor' | 'card_changed' | 'not_editable' | 'not_found' | 'bad_text' | 'server';

export class EditError extends Error {
  constructor(
    readonly kind: EditErrorKind,
    readonly reason?: QuestionTextError,
  ) {
    super(`Editing failed: ${kind}`);
    this.name = 'EditError';
  }
}

/** A published course version, as the server names it. */
export interface VersionRef {
  version: number;
  contentHash: string;
}

/** What the server did with an edited question. */
export interface QuestionEdit {
  card: { id: string; front: RichText };
  /** The version the edit was made on. */
  base: VersionRef;
  /** The version published with the edit; null when the text says what the card already said. */
  version: (VersionRef & { publishedAt: number }) | null;
}

const TIMEOUT_MS = 20_000;
/** Publishing rewrites the course file on the server, which takes longer than a plain call. */
const SAVE_TIMEOUT_MS = 45_000;

async function call(code: string, path: string, init: { method: 'GET' | 'POST'; body?: unknown; timeout: number }): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeout);
  let response: Response;
  try {
    response = await fetch(`${SYNC_URL}${path}`, {
      method: init.method,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${code}`,
        ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
  } catch {
    throw new EditError('offline');
  } finally {
    clearTimeout(timer);
  }
  let data: { error?: string; detail?: { reason?: QuestionTextError } } & Record<string, unknown>;
  try {
    data = await response.json();
  } catch {
    throw new EditError('server');
  }
  if (response.ok) return data;
  switch (data.error) {
    case 'invalid_code':
    case 'account_disabled':
      throw new EditError('invalid_code');
    case 'not_editor':
      throw new EditError('not_editor');
    case 'card_changed':
      throw new EditError('card_changed');
    case 'not_editable':
      throw new EditError('not_editable');
    case 'card_not_found':
    case 'card_not_published':
      throw new EditError('not_found');
    case 'bad_text':
      throw new EditError('bad_text', data.detail?.reason);
    default:
      throw new EditError(response.status === 401 ? 'invalid_code' : 'server');
  }
}

/** Whether this sync code may edit content from the app. */
export async function fetchEditorAccess(code: string): Promise<boolean> {
  const data = (await call(code, '/v1/account', { method: 'GET', timeout: TIMEOUT_MS })) as { editor?: unknown };
  return data.editor === true;
}

/**
 * Saves a card's question: `text` is the new question as Markdown without its pictures,
 * `previous` the text the phone showed (`questionMarkdown` of its copy).
 */
export async function sendQuestion(code: string, cardId: string, edit: { text: string; previous: string }): Promise<QuestionEdit> {
  return (await call(code, `/v1/cards/${encodeURIComponent(cardId)}/question`, { method: 'POST', body: edit, timeout: SAVE_TIMEOUT_MS })) as QuestionEdit;
}
