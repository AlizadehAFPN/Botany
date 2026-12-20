/** Responses, errors and input checks shared by every route. */

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** Extra detail for the admin panel, e.g. which field was wrong. Never secrets. */
    readonly detail?: unknown,
  ) {
    super(code);
  }
}

/** The app calls from a phone, so any origin may call the app routes. Admin routes send no CORS headers. */
export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}

/** Reads a JSON request body of at most `maxBytes`. */
export async function readJson(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > maxBytes) throw new HttpError(413, 'too_large');
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, 'too_large');
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'bad_json');
  }
  if (!isObject(body)) throw new HttpError(400, 'bad_body');
  return body;
}

// ── Input checks ────────────────────────────────────────────────────────────
// Each throws 400 with the name of the field that is wrong.

export const bad = (field: string) => new HttpError(400, 'bad_request', { field });

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function obj(v: unknown, field: string): Record<string, unknown> {
  if (!isObject(v)) throw bad(field);
  return v;
}

export function list(v: unknown, field: string, max = Infinity): unknown[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > max) throw bad(field);
  return v;
}

export function str(v: unknown, field: string, max: number, min = 1): string {
  if (typeof v !== 'string' || v.length < min || v.length > max) throw bad(field);
  return v;
}

/** A string, or null for null, undefined or an empty string. */
export function optStr(v: unknown, field: string, max: number): string | null {
  if (v === null || v === undefined || v === '') return null;
  return str(v, field, max);
}

export function int(v: unknown, field: string, min = 0): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min) throw bad(field);
  return v;
}

export function optInt(v: unknown, field: string): number | null {
  return v === null || v === undefined ? null : int(v, field);
}

export function num(v: unknown, field: string, min = 0): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min) throw bad(field);
  return v;
}

export function optNum(v: unknown, field: string): number | null {
  return v === null || v === undefined ? null : num(v, field);
}

export function bool(v: unknown, field: string): boolean {
  if (typeof v !== 'boolean') throw bad(field);
  return v;
}

export function oneOf<T extends string>(v: unknown, field: string, values: readonly T[]): T {
  if (typeof v !== 'string' || !values.includes(v as T)) throw bad(field);
  return v as T;
}

export function strings(v: unknown, field: string, maxItems: number, maxLength: number): string[] {
  return list(v, field, maxItems).map((s) => str(s, field, maxLength));
}

/** Course and chapter ids: letters (any script), digits, `-` and `_`, at most 64. Same rule as the content files. */
export const SLUG_RE = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,63}$/u;
/** Card and question ids, e.g. `c-k3f9a2`. */
export const ITEM_ID_RE = /^[\p{L}\p{N}][\p{L}\p{N}_-]{1,47}$/u;
export const SHA256_RE = /^[0-9a-f]{64}$/;

export function slug(v: unknown, field: string): string {
  if (typeof v !== 'string' || !SLUG_RE.test(v)) throw bad(field);
  return v;
}

export function itemId(v: unknown, field: string): string {
  if (typeof v !== 'string' || !ITEM_ID_RE.test(v)) throw bad(field);
  return v;
}

/** An asset key: a relative POSIX path under `courses/`, without `.` or `..` parts. */
export function assetKey(v: unknown, field: string): string {
  if (typeof v !== 'string' || v.length > 400 || !v.startsWith('courses/')) throw bad(field);
  if (v.split('/').some((part) => part === '' || part === '.' || part === '..')) throw bad(field);
  return v;
}

const ID_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/** A new card or question id like the content files use, e.g. `c-k3f9a2`. */
export function newItemId(prefix: 'c' | 'q'): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  // 256 is a multiple of 32, so masking keeps every character equally likely.
  return `${prefix}-${Array.from(bytes, (b) => ID_ALPHABET[b & 31]).join('')}`;
}
