/** HTTP client for the sync server. Never put the sync code in an error message or log. */
import type { CourseSnapshot, ListedCourse } from '@/catalog/snapshot';
import type { ContentApi, EnrollmentChange } from '@/features/content/sync';

import { SYNC_URL } from './config';
import type { Changes, Confirmed, PullPage, SyncApi } from './types';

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
/** A course file can be a few hundred kilobytes. */
const COURSE_TIMEOUT_MS = 90_000;

interface RequestOptions {
  method?: 'GET' | 'POST';
  code?: string;
  body?: unknown;
  timeout?: number;
}

async function request<T>(
  baseUrl: string,
  path: string,
  { method = 'GET', code, body, timeout = TIMEOUT_MS }: RequestOptions,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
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

/** Throws SyncError('invalid_code') unless the server knows this code. */
export async function checkSyncCode(code: string, baseUrl: string = SYNC_URL): Promise<void> {
  await request(baseUrl, '/v1/account', { code });
}

/** The server's API for one account: progress (SyncApi) and courses (ContentApi). */
export function syncApi(code: string, baseUrl: string = SYNC_URL): SyncApi & ContentApi {
  return {
    push: (changes: Changes) => request<Confirmed>(baseUrl, '/v1/push', { method: 'POST', code, body: changes }),
    pull: (after: number) => request<PullPage>(baseUrl, `/v1/pull?after=${after}`, { code }),
    catalog: async () => (await request<{ courses: ListedCourse[] }>(baseUrl, '/v1/catalog', { code })).courses,
    enrollments: async (change: EnrollmentChange) =>
      (await request<{ courses: ListedCourse[] }>(baseUrl, '/v1/enrollments', { method: 'POST', code, body: change })).courses,
    snapshot: (courseId: string, version: number) =>
      request<CourseSnapshot>(baseUrl, `/v1/courses/${encodeURIComponent(courseId)}/versions/${version}`, {
        code,
        timeout: COURSE_TIMEOUT_MS,
      }),
    imageRequest: (sha256: string) => ({ url: `${baseUrl}/v1/images/${sha256}`, headers: { Authorization: `Bearer ${code}` } }),
  };
}
