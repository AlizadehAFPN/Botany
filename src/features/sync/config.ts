/**
 * Address of the sync server (server/sync, a Cloudflare Worker).
 * A public URL, not a secret: the only credential is each user's sync code,
 * which is made at runtime and never part of the app build.
 */
export const SYNC_URL = 'https://botany-sync.morur-app.workers.dev';
