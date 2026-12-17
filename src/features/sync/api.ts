/** HTTP client for the sync server. Never put the sync code in an error message or log. */
import { SYNC_URL } from './config';
import type { Changes, PullPage, SyncApi } from './types';

export type SyncErrorKind = 'offline' | 'invalid_code' | 'server';

export class SyncError extends Error {
  constructor(
    readonly kind: SyncErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'SyncError';
  }
}

const TIMEOUT_MS = 20_000;

interface RequestOptions {
  method?: 'GET' | 'POST';
  code?: string;
  body?: unknown;
}

async function request<T>(baseUrl: string, path: string, { method = 'GET', code, body }: RequestOptions): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(code ? { Authorization: `Bearer ${code}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    throw new SyncError('offline', `Could not reach the sync server (${path})`);
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 401) throw new SyncError('invalid_code', 'The sync code was not accepted');
  if (!response.ok) throw new SyncError('server', `Sync server answered ${response.status} (${path})`);
  try {
    return (await response.json()) as T;
  } catch {
    throw new SyncError('server', `Sync server sent an unreadable answer (${path})`);
  }
}

/** Asks the server for a new sync code (a new, empty account). */
export async function createSyncCode(baseUrl: string = SYNC_URL): Promise<string> {
  const { code } = await request<{ code: string }>(baseUrl, '/v1/account', { method: 'POST' });
  return code;
}

/** Throws SyncError('invalid_code') unless the server knows this code. */
export async function checkSyncCode(code: string, baseUrl: string = SYNC_URL): Promise<void> {
  await request(baseUrl, '/v1/account', { code });
}

export function syncApi(code: string, baseUrl: string = SYNC_URL): SyncApi {
  return {
    push: (changes: Changes) =>
      request<Omit<Changes, 'logs'>>(baseUrl, '/v1/push', { method: 'POST', code, body: changes }),
    pull: (after: number) => request<PullPage>(baseUrl, `/v1/pull?after=${after}`, { code }),
  };
}
