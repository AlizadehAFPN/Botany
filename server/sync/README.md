# botany-sync

The server that keeps study progress in step between one person's phones: a Cloudflare
Worker (`src/index.ts`) with a D1 database (`migrations/`). Free tier: 100,000 requests a
day, 5 GB, never paused. How the app uses it: `docs/ARCHITECTURE.md` → "Sync between phones".

## API

Every call except creating a code sends `Authorization: Bearer <sync code>`.

| Call | Does |
| --- | --- |
| `POST /v1/account` | Makes a new sync code → `{ code }` |
| `GET /v1/account` | 204 if the code is known, 401 if not |
| `POST /v1/push` | `{ cards, logs, chapters }` (≤ 500 rows) → the server's state of the cards and chapters sent |
| `GET /v1/pull?after=N` | Changes after cursor `N` → `{ cards, logs, chapters, cursor, more }` |

Codes are stored only as SHA-256 hashes, so the database alone cannot be used to read anyone's
progress.

## Credentials

Wrangler needs a Cloudflare API token (Workers Scripts edit + D1 edit) and the account id.
**Never put them in this repository**: not in a `.env`, not in `wrangler.jsonc`. Expo and EAS
read a `.env` anywhere in the project. Keep them in a private file outside the project, e.g.
`~/.config/botany-sync/cloudflare.env` (mode 600):

```sh
CLOUDFLARE_API_TOKEN=…
CLOUDFLARE_ACCOUNT_ID=…
```

and load it only for the command that needs it (below). The `database_id` in
`wrangler.jsonc` and the Worker's URL are public identifiers, not secrets.

## Run locally

```bash
cd server/sync
npx wrangler@4 d1 migrations apply botany-sync --local
npx wrangler@4 dev --port 8787
```

Two phones syncing through the local server, using the app's real sync code (from the
project root):

```bash
SYNC_E2E_URL=http://127.0.0.1:8787 npx jest src/features/sync/__tests__/e2e.node.test.ts
```

## Deploy

```bash
cd server/sync
(set -a; . ~/.config/botany-sync/cloudflare.env; npx wrangler@4 d1 migrations apply botany-sync --remote)
(set -a; . ~/.config/botany-sync/cloudflare.env; npx wrangler@4 deploy)
```

Add a schema change as a new file in `migrations/` (never edit one that has been applied),
apply it with the first command, then deploy. The app's `SYNC_URL`
(`src/features/sync/config.ts`) must point at the deployed Worker.
