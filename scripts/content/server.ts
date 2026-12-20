/**
 * Calling the server's admin API from scripts on this computer (the importer, the server tests).
 *
 * The admin token is a secret: it is read from a file outside the repository (or from the
 * BOTANY_ADMIN_TOKEN environment variable) and never printed.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface AdminServer {
  url: string;
  token: string;
}

export class AdminError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: unknown,
    where: string,
  ) {
    super(`${where} → ${status} ${code}${detail ? ` ${JSON.stringify(detail)}` : ''}`);
  }
}

/** Reads `ADMIN_TOKEN=…` from a file such as server/sync/.dev.vars or ~/.config/botany-sync/admin-staging.env. */
export function readTokenFile(file: string): string {
  const resolved = file.startsWith('~/') ? path.join(os.homedir(), file.slice(2)) : file;
  const text = fs.readFileSync(resolved, 'utf8');
  const match = /^\s*ADMIN_TOKEN\s*=\s*"?([^"\s]+)"?\s*$/m.exec(text);
  if (!match) throw new Error(`${file} has no ADMIN_TOKEN line`);
  return match[1];
}

export function adminServer(url: string, tokenFile?: string): AdminServer {
  const token = tokenFile ? readTokenFile(tokenFile) : process.env.BOTANY_ADMIN_TOKEN;
  if (!token) throw new Error('no admin token: pass --token-file <file> or set BOTANY_ADMIN_TOKEN');
  return { url: url.replace(/\/+$/, ''), token };
}

/** One admin call. `body` is sent as JSON, or as raw bytes with `contentType`. */
export async function call<T>(
  server: AdminServer,
  method: string,
  pathname: string,
  body?: unknown,
  contentType?: string,
): Promise<T> {
  const raw = body instanceof Uint8Array;
  const response = await fetch(`${server.url}${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${server.token}`,
      ...(body === undefined ? {} : { 'Content-Type': raw ? (contentType ?? 'application/octet-stream') : 'application/json' }),
    },
    body: body === undefined ? undefined : raw ? new Blob([body as Uint8Array<ArrayBuffer>]) : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  if (!response.ok) {
    const error = (parsed ?? {}) as { error?: string; detail?: unknown };
    throw new AdminError(response.status, error.error ?? 'error', error.detail, `${method} ${pathname}`);
  }
  return parsed as T;
}
