import "server-only";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Settings, from environment variables (in Vercel: Project → Settings → Environment Variables).
 *
 *   SYNC_URL            the Worker the panel manages (production or staging)
 *   ADMIN_TOKEN         that Worker's admin secret
 *   PANEL_ADMINS        GitHub usernames or numeric ids allowed in, comma separated
 *   AUTH_SECRET         encrypts the sign-in cookie (`openssl rand -base64 33`)
 *   AUTH_GITHUB_ID      the GitHub OAuth app
 *   AUTH_GITHUB_SECRET
 *
 * Only on this computer (`npm run dev`), never in a deployment:
 *   ADMIN_TOKEN_FILE    read ADMIN_TOKEN from a file outside the project instead
 *   PANEL_DEV_LOGIN=1   a sign-in button that skips GitHub
 * Development talks to staging unless SYNC_URL says otherwise.
 */

const STAGING_URL = "https://botany-sync-staging.morur-app.workers.dev";
export const isDevelopment = process.env.NODE_ENV === "development";

export function syncUrl(): string {
  const url = process.env.SYNC_URL || (isDevelopment ? STAGING_URL : undefined);
  if (!url) throw new Error("SYNC_URL is not set (in Vercel: Project → Settings → Environment Variables)");
  return url.replace(/\/+$/, "");
}

export type ServerName = "production" | "staging" | "local";

/** Which server the panel is changing, shown in the header so the two are never confused. */
export function serverName(): ServerName {
  const host = new URL(syncUrl()).hostname;
  if (host === "127.0.0.1" || host === "localhost") return "local";
  return host.includes("staging") ? "staging" : "production";
}

let tokenFromFile: string | undefined;

export function adminToken(): string {
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN;
  const file = isDevelopment ? process.env.ADMIN_TOKEN_FILE : undefined;
  if (file) {
    if (tokenFromFile === undefined) {
      const resolved = file.startsWith("~/") ? path.join(os.homedir(), file.slice(2)) : file;
      const match = /^\s*ADMIN_TOKEN\s*=\s*"?([^"\s]+)"?\s*$/m.exec(fs.readFileSync(resolved, "utf8"));
      if (!match) throw new Error("ADMIN_TOKEN_FILE has no ADMIN_TOKEN line");
      tokenFromFile = match[1];
    }
    return tokenFromFile;
  }
  throw new Error("ADMIN_TOKEN is not set");
}

/** GitHub accounts allowed in: usernames (any case) and numeric ids. */
export function allowedGithubAccounts(): Set<string> {
  return new Set(
    (process.env.PANEL_ADMINS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export const devLoginEnabled = isDevelopment && process.env.PANEL_DEV_LOGIN === "1";
