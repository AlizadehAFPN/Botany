/**
 * Address of the sync server (server/sync, a Cloudflare Worker).
 * A public URL, not a secret: the only credential is each user's sync code,
 * which is made in the admin panel and never part of the app build.
 *
 * EXPO_PUBLIC_SYNC_URL, set when starting Metro, points a test build at the staging server:
 *   EXPO_PUBLIC_SYNC_URL=https://botany-sync-staging.morur-app.workers.dev npx expo start --port 8082 --clear
 */
export const SYNC_URL = process.env.EXPO_PUBLIC_SYNC_URL || 'https://botany-sync.morur-app.workers.dev';
