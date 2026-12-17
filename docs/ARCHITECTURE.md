# Architecture

The app is split into **content** (read-only, authored as files, bundled into the app) and
**progress** (what the user did, stored on the device in SQLite). Nothing needs a network;
the optional sync between phones (below) only copies progress when a network is there.

```
content/**            Markdown + YAML + images, written by hand
   │  yarn content (scripts/content/build.ts)
   ▼
src/catalog/generated catalog.json + assets.ts (image require map) — never edit by hand
   │
src/catalog           Catalog: in-memory index of courses, chapters, cards, questions
src/db                SQLite database (expo-sqlite), migrations, TanStack Query keys
src/features/*        One folder per feature: pure logic, storage, hooks, components
src/ui                Theme tokens, primitives (AppText, Button, Surface…), RichContent
src/app               Expo Router routes — thin screens that compose features
server/sync           Cloudflare Worker + D1 that keeps progress in step between phones
```

## Principles

- **Routes are thin.** Files in `src/app/` only read params and compose feature components.
  Logic lives in `src/features/<feature>/`.
- **Pure logic is separated from I/O.** `queue.ts`, `scheduler.ts`, `grading.ts` and
  `materialize.ts` are pure and unit-tested; `storage.ts` files hold the SQL; `hooks.ts` wrap
  storage in TanStack Query.
- **Content is compiled ahead of time.** Validation, ID assignment and image sizing happen in
  `scripts/content/` at build time, so the app never parses Markdown or YAML at runtime.
- **Progress refers to content by stable IDs.** Editing a card's text keeps its history;
  changing its `id` starts a new card. Grouping (`parts` in `course.yml`, mirroring the
  textbook's contents) is metadata only: regrouping or moving cards between chapters keeps
  every review.
- **Days follow the device clock.** A card scheduled "in N days" is due at 8:00 local time on
  the Nth calendar day after the review (`DAY_START_HOUR` in `src/lib/format.ts`); only cards
  still being learned are timed in minutes. Free practice (`mode: 'all'`) never writes to the
  schedule.
- **Unused features are switched off, not deleted.** `src/lib/features.ts` hides a feature's
  entry points (exams are off for now) while its code, routes and data stay.
- **Exams are snapshots.** An attempt stores its questions, so history stays readable after
  the content changes.
- **All UI strings are in `src/i18n/fa.ts`.**

## Data

| Table | Holds |
| --- | --- |
| `card_state` | Current schedule per card (`due`, scheduler-private `data` JSON) |
| `review_log` | Every flashcard review (for stats and future re-scheduling) |
| `chapter_progress` | When a chapter was opened / marked read |
| `exam_attempt` | Exam config, question snapshot, score |
| `exam_answer` | One row per answered question |
| `sync_state` | Sync bookkeeping (the pull cursor) |

Settings (theme, text size, daily new cards, exam defaults) live in `src/settings/store.ts`
(zustand, persisted in SQLite key-value storage).

All progress query keys start with `'progress'`; `useInvalidateProgress()` refreshes every
screen after a write (and tells sync there is something to send).

## Sync between phones

Optional, for one person with several phones. Settings → "همگام‌سازی بین گوشی‌ها" makes a
24-character sync code on the first phone; entering it on another phone connects that one too.
The code is the only key: it is made by the server at runtime, kept in the phone's key-value
storage and stored on the server only as its SHA-256. No account, no e-mail.

- **What syncs:** `card_state`, `review_log` and `chapter_progress`. Exams and settings stay
  per phone.
- **When:** on launch, on returning to the app, a few seconds after a review or a chapter
  change, and from "sync now" (`src/features/sync/SyncManager.tsx`, `runner.ts`).
- **Merging** (same rules in `storage.ts` and the Worker): a card keeps its most recent
  review; every review is kept, identified by `review_log.uid`; a chapter keeps its latest
  opening and its latest read/unread change (`completed_updated_at`).
- **What is left to send** is found without clocks: each synced row remembers what the server
  last confirmed (`synced_last_review`, `synced_opened_at`, `synced_completed_updated_at`,
  `review_log.synced`). The app's own writes never touch those columns.
- **Downloading** pages through the server's per-code change counter (`sync_state.pull_cursor`).
- **One writer at a time:** expo-sqlite shares one connection, so every transaction that can
  run beside sync goes through `withWriteLock` (`src/db/writeLock.ts`).
- "Reset progress" clears this phone only and disconnects it, so the server's copy is not
  downloaded straight back.

The server lives in `server/sync` (see its README for deploy steps). Its address,
`SYNC_URL` in `src/features/sync/config.ts`, is public; the Cloudflare credentials used to
deploy it are never in the project.

## Extension points

### Add a database change
Append a migration to `migrations` in `src/db/migrations.ts`. Never edit a migration that
has shipped. Add new progress tables to `PROGRESS_TABLES` so "reset progress" clears them.
Wrap any new multi-statement write in `withWriteLock` + `withTransactionAsync`. To sync a new
table, give it a stable row id and a "synced" marker, and add it to `src/features/sync` and
`server/sync` (a new migration on both sides).

### Add a setting
Add the field to `Settings` and `DEFAULT_SETTINGS` in `src/settings/store.ts`, then a control
in `src/app/(tabs)/settings.tsx`. Bump `version` and handle `migrate` only if an existing
setting changes meaning.

### Add a question type
1. Authoring: add it to `questionSchema` and `QUESTION_TYPE_ALIASES` in `scripts/content/schema.ts`,
   and to `Question` in `src/catalog/types.ts`.
2. Exams: add the item and response kinds in `src/features/quiz/types.ts`. TypeScript then
   points at every switch to update: `grading.ts`, `materialize.ts`, `QuizItemView.tsx`.

### Add a Markdown block (e.g. formulas)
Add it to `Block` in `src/catalog/types.ts`, emit it in `scripts/content/markdown.ts`, render it
in `BlockView` in `src/ui/rich/RichContent.tsx`. Bump `CATALOG_SCHEMA_VERSION`.

### Change the spaced-repetition algorithm
Implement the `Scheduler` interface in `src/features/flashcards/scheduler.ts` and export it as
`scheduler`. Each saved schedule records which scheduler wrote it; cards written by another
scheduler start fresh, and `review_log` keeps the full history if you want to replay it.

### Add a screen
Create a file under `src/app/` (Expo Router). Tab roots use `<Screen tab title=…>`; stack
screens use `<Screen>` and set their header with `<Stack.Screen options={…} />`.

### Add a language
Copy `src/i18n/fa.ts`, translate, and switch the import (or add a selector). RTL is forced in
`app.json` (`expo-localization` plugin, `forcesRTL`); turn it off for an LTR language.

### Change the logo, icons or launch animation
The logo (a vine curling round a nucleus into a leaf) is drawn by code: shapes in
`scripts/brand/mark.py`, colours and outputs in `scripts/brand/build.py`. Run
`python3 scripts/brand/build.py` (needs Pillow and Google Chrome) to regenerate the app icon,
Android adaptive icon, favicon, iOS Icon Composer icon (`assets/expo.icon`), native splash
images and `src/features/intro/geometry.ts`. Icon and splash changes need a native rebuild.
The launch animation (`src/features/intro/LaunchIntro.tsx`) is plain views and images, no
native module; `features.launchIntro` turns it off. Its canvas width must equal the splash
`imageWidth` in `app.json` (200) so the native splash's seed lines up with the animation's.

## Right-to-left

The layout is forced RTL natively (`expo-localization` with `forcesRTL: true` in `app.json`),
so `start`/`end`, rows and the navigation all mirror. Content may mix Persian and English:
`src/ui/bidi.ts` detects each block's direction from its first strong character and
`RichContent` applies it per paragraph. Directional icons are mirrored in `Icon.tsx`.

## Checks

`yarn run check` runs the content check, TypeScript (app, scripts and the sync server), ESLint
and Jest. `scripts/` and `server/sync/` have their own `tsconfig.json`, so Node and Worker
globals never leak into app code. Storage tests run real SQL on Node's built-in SQLite
(`src/test/sqlite.ts`).

## Secrets

The app uses no API keys, tokens or `.env` files. Keep it that way: anything in a bundled file
ships in plain text inside the app binary, and Expo and EAS read a `.env` in the project
(`.gitignore` keeps it out of git; keep it out of the folder entirely). The sync server's
address and D1 database id are public identifiers. Cloudflare API tokens and R2 keys stay
outside the project (see `server/sync/README.md`).
