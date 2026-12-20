/**
 * Who is calling. The app sends its sync code; the admin panel sends the admin token.
 * Both arrive as `Authorization: Bearer <secret>`.
 *
 * Sync codes are stored only as their SHA-256 (the account id), so the database alone
 * cannot be used to sign in as anyone. Codes are made only from the admin panel.
 */
import { HttpError } from './http';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: no I, L, O, U
const CODE_LENGTH = 24; // 120 random bits
/** last_seen_at is written at most this often per account, not on every request. */
const SEEN_EVERY_MS = 5 * 60_000;

export interface Ctx {
  request: Request;
  env: Env;
  url: URL;
  exec: ExecutionContext;
}

function bearer(request: Request): string {
  return (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
}

/** Resolves the request's sync code to its account id, or throws 401 (unknown) or 403 (turned off). */
export async function authenticate(ctx: Ctx): Promise<string> {
  const code = normalizeCode(bearer(ctx.request));
  if (!code) throw new HttpError(401, 'invalid_code');
  const id = await hashCode(code);
  const row = await ctx.env.DB.prepare('SELECT disabled, last_seen_at FROM account WHERE id = ?1')
    .bind(id)
    .first<{ disabled: number; last_seen_at: number | null }>();
  if (!row) throw new HttpError(401, 'invalid_code');
  if (row.disabled) throw new HttpError(403, 'account_disabled');
  const now = Date.now();
  if ((row.last_seen_at ?? 0) < now - SEEN_EVERY_MS) {
    ctx.exec.waitUntil(ctx.env.DB.prepare('UPDATE account SET last_seen_at = ?2 WHERE id = ?1').bind(id, now).run());
  }
  return id;
}

/** Throws unless the request carries the admin token. Admin routes do not exist when no token is set. */
export async function requireAdmin(ctx: Ctx): Promise<void> {
  const expected = ctx.env.ADMIN_TOKEN;
  if (!expected || expected.length < 32) throw new HttpError(404, 'not_found');
  const given = bearer(ctx.request);
  // Compare digests: same length whatever was sent, and compared in constant time.
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  if (!crypto.subtle.timingSafeEqual(a, b)) throw new HttpError(401, 'unauthorized');
}

async function digest(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
}

export function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  // 256 is a multiple of 32, so masking keeps every character equally likely.
  return Array.from(bytes, (b) => ALPHABET[b & 31]).join('');
}

/** Same rules as the app: case and dashes ignored, O→0 and I/L→1 forgiven. */
export function normalizeCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{24}$/.test(code) ? code : null;
}

export async function hashCode(code: string): Promise<string> {
  return hex(await digest(code));
}

export function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}
