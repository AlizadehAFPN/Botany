# botany-sync

The app's server: a Cloudflare Worker (`src/`) with a D1 database (`migrations/`) and an R2
bucket. It keeps one person's study progress in step between their phones, and serves the
courses written in the admin panel. Free tier: 100,000 requests a day, 5 GB of rows, 10 GB of
files, never paused. How the app uses it: `docs/ARCHITECTURE.md` → "Sync between phones".

| | Production | Staging (for trying changes) |
| --- | --- | --- |
| Worker | `botany-sync` | `botany-sync-staging` |
| URL | `https://botany-sync.morur-app.workers.dev` | `https://botany-sync-staging.morur-app.workers.dev` |
| D1 | `botany-sync` | `botany-sync-staging` |
| R2 | `botany-content` | `botany-content-staging` |
| Admin token file | `~/.config/botany-sync/admin-production.env` | `~/.config/botany-sync/admin-staging.env` |

## How content flows

The panel edits a **draft** (tables `course`, `chapter`, `card`, `question`, `image`, `figure`).
Publishing compiles the draft with `packages/content-core` (the same compiler the content files
use) into one immutable file per version, R2 `courses/<id>/v<N>.json`, listed in
`course_version`. Images are stored once each as R2 `img/<sha256>`. Phones download only the
versions and images they do not have yet.

Progress is stored against course, chapter, card and question ids, so anything that was ever
published (`published_item`) can be archived but never deleted, and its id is never reused.

## API

### App: `Authorization: Bearer <sync code>`

| Call | Does |
| --- | --- |
| `GET /v1/account` | 200 `{ editor }` if the code is known (whether it may edit content from the app), 401 if not, 403 `account_disabled` if turned off |
| `POST /v1/account` | Always 403 `invite_only`: codes are made in the admin panel |
| `POST /v1/push` | `{ cards, logs, chapters, exams, exam_deletes }` (≤ 500 rows, ≤ 2 MB) → the server's state of the cards and chapters sent |
| `GET /v1/pull?after=N` | Changes after cursor `N` → `{ cards, logs, chapters, exams, cursor, more }` |
| `GET /v1/catalog` | `{ courses }`: published courses (`CatalogEntry` + `contentHash`, `schemaVersion`, `enrolled`, `archived`), in library order |
| `POST /v1/enrollments` | `{ enroll: [id], unenroll: [id] }` → `{ courses }` as above |
| `GET /v1/courses/:id/versions/:n` | A published course file (`CourseSnapshot`), cacheable forever |
| `GET /v1/images/:sha256` | An image, cacheable forever |
| `POST /v1/cards/:id/question` | Editor codes only: `{ text, previous }` → `{ card, base, version }`; see below |
| `POST /v1/ask` | `{ page, notes, related, messages }` → the answer as it is written, one JSON line at a time; see below |

Exams are sent once finished and never change; `config`, `items` and `answers` travel as JSON
text. Deleting one leaves a tombstone (`deleted: 1`, everything else null) so every phone
deletes it too.

A code the panel marks as editor (`editor`, off by default) may change a flashcard's question
from the app. `text` is the question as Markdown without its pictures (paragraphs and lists
only) and `previous` the text the phone showed; the server changes only that card in the
newest published version, publishes it as the next version at once, and writes the same
change into the draft, keeping the card's pictures. Unpublished panel edits stay unpublished
and marked as such. Errors: 403 `not_editor`, 404 `card_not_found`, 409 `card_changed`
(`previous` is not the published text), `card_not_published`, `not_editable` (pictures
inside the text, or formatting the app cannot write back exactly), 400 `bad_text`
(`detail.reason`: `empty`, `too_long`, `image`, `unsupported`).

`/v1/ask` answers a question from the notes, which the app sends: `page` says in words what is
open in the app (a chapter, a flashcard, a course; ≤ 300 characters, empty for none), `notes`
is that page's notes as Markdown (≤ 60,000 characters), and `related` is what the app's search
found for the question elsewhere in the notes, headed by chapter (≤ 30,000). An app from before
`page` sends `course` and `chapter` (titles) instead, which still works. `messages` is the
conversation, `{ role: 'user' | 'assistant', content }` (≤ 24, each ≤ 12,000 characters, a
question ≤ 2,000), ending with the new question; the model sees its last 10 turns. The model is
Workers AI `@cf/google/gemma-4-26b-a4b-it` with thinking off, told to answer in Persian, to look
at the open page first, to name the chapter when the answer comes from elsewhere, and to mark
only what is in none of the notes «تکمیلی». The reply
is `application/x-ndjson`: `{"text":"…"}` lines, then `{"done":true,"cut":false}` (`cut` when
it ran out of length). Nothing is stored. Errors: 400 `bad_request`, 429 `ai_limit` (the Free
plan's 10,000 neurons a day are used up; they come back at 00:00 UTC), 502 `ai_failed`.

### Admin panel and importer: `Authorization: Bearer <ADMIN_TOKEN>`

All under `/admin/v1`. Shapes are the `Draft*` types in `packages/content-core/src/draft.ts`.

| Call | Does |
| --- | --- |
| `GET /courses` · `POST /courses` · `POST /courses/order` | List (with counts, latest version, unpublished changes), create, library order |
| `GET /courses/:id` | `{ draft, published }`: the whole draft and every id ever published |
| `PATCH` · `DELETE /courses/:id` | Edit or archive (`archived: true`); delete only if never published |
| `PUT /courses/:id/draft` | Replace the whole draft (the importer); refused if it drops a published id |
| `POST /courses/:id/chapters` · `…/chapters/order` · `PATCH`/`DELETE …/chapters/:local` | Chapters |
| `POST /courses/:id/cards` · `…/cards/order` · `PATCH`/`DELETE …/cards/:card` | Cards (ids made by the server); `chapterId` in a PATCH moves a card |
| same under `/questions` | Questions |
| `PUT /blobs/:sha256` | Image bytes (R2 checks the SHA-256) |
| `GET /images/:sha256` | An image's bytes, for the panel's previews |
| `POST` · `DELETE /courses/:id/images` | List an uploaded image under an asset key (`?key=` to delete) |
| `PUT` · `DELETE /courses/:id/figures` | Numbered badges of a figure (`?key=` to delete) |
| `GET` · `POST /courses/:id/versions` | Versions; publish `{ snapshot, note }` built with `buildSnapshot` (content-core `publish.ts`) |
| `GET /courses/:id/versions/:n` · `POST …/:n/republish` | One version's file; publish an older version again as the newest |
| `GET` · `POST /accounts` | People with a study summary; `{ label, courses? }` makes a code, returned only once |
| `GET` · `PATCH /accounts/:id` | Courses with progress, reviews per day (`?tz=` minutes, default Iran), exams; `{ label, disabled, editor }` |
| `PUT` · `DELETE /accounts/:id/enrollments/:course` | Join or leave a course for someone |
| `GET /accounts/:id/exams/:exam` | One exam with its questions and answers |

Without `ADMIN_TOKEN` set, every admin route answers 404.

## Credentials

**Never put them in this repository**: not in a `.env`, not in `wrangler.jsonc`. Expo and EAS
read a `.env` anywhere in the project. Keep them in private files outside the project, in
`~/.config/botany-sync/` (folder mode 700, files mode 600):

- `cloudflare.env`: `CLOUDFLARE_API_TOKEN` (Workers Scripts, D1 and R2 edit) and `CLOUDFLARE_ACCOUNT_ID`, for Wrangler.
- `admin-staging.env`, `admin-production.env`: `ADMIN_TOKEN=<64 hex>`, the Worker's admin secret
  (also set in the Worker with `wrangler secret put ADMIN_TOKEN`, and later in the panel's
  Vercel settings). Make one with `printf 'ADMIN_TOKEN=%s\n' "$(openssl rand -hex 32)"`.

Load them only for the command that needs them (below). Ids in `wrangler.jsonc` and the
Workers' URLs are public identifiers, not secrets.

## Run locally

```bash
cd server/sync
printf 'ADMIN_TOKEN=%s\n' "$(openssl rand -hex 32)" > .dev.vars   # once; .dev.vars is git-ignored
npx wrangler@4 d1 migrations apply botany-sync --local
npx wrangler@4 dev --port 8787
```

Then, from the project root:

```bash
yarn test:server                                                        # the whole API
SYNC_E2E_URL=http://127.0.0.1:8787 npx jest src/features/sync/__tests__/e2e.node.test.ts   # two phones syncing
npx tsx scripts/content/import.ts --server http://127.0.0.1:8787 --token-file server/sync/.dev.vars --publish
```

The importer copies `content/` to a server with the same ids, checks that the server's copy
compiles to exactly what the files compile to and matches `catalog.json`, and with `--publish`
publishes each course.

## Deploy

Staging first (`--env staging`), production without it. Apply migrations before deploying:

```bash
cd server/sync
(set -a; . ~/.config/botany-sync/cloudflare.env; npx wrangler@4 d1 migrations apply botany-sync-staging --remote --env staging)
(set -a; . ~/.config/botany-sync/cloudflare.env; npx wrangler@4 deploy --env staging)
```

Back up production before changing it:

```bash
(set -a; . ~/.config/botany-sync/cloudflare.env; npx wrangler@4 d1 export botany-sync --remote --output ~/.config/botany-sync/backup-$(date +%Y%m%d-%H%M).sql)
```

Add a schema change as a new file in `migrations/` (never edit one that has been applied).
Run `npx wrangler@4 types` after changing `wrangler.jsonc`. The app's `SYNC_URL`
(`src/features/sync/config.ts`) must point at the production Worker.
