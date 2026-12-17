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
  every review. Courses and chapters declare their `id` in `course.yml` / the summary's
  front matter (required), so folder names only set the order and can change freely; a
  chapter's progress id is `<course id>.<chapter id>`.
- **Shipped ids are guarded.** The committed `catalog.json` is the record of the ids the
  last build had. `scripts/content/guard.ts` compares every build against it: an id that
  disappears stops the build (`yarn content --allow-removed` for a deliberate deletion), a
  duplicated id names the copy, and a card moved to another course is reported.
- **Courses are independent.** Adding a course changes nothing for the others: ids never
  collide (chapter ids are namespaced, card ids are unique across courses), and the daily
  new-card allowance applies per course (`newCardBudgets` in `src/features/flashcards/queue.ts`).
  Today's review covers every course; each course screen reviews just that course.
- **Days follow the device clock.** A card scheduled "in N days" is due at 8:00 local time on
  the Nth calendar day after the review (`DAY_START_HOUR` in `src/lib/format.ts`); only cards
  still being learned are timed in minutes. Free practice (`mode: 'all'`) never writes to the
  schedule.
- **Unused features are switched off, not deleted.** `src/lib/features.ts` hides a feature's
  entry points (exams are off for now) while its code, routes and data stay.
- **Exams are snapshots.** An attempt stores its questions, so history stays readable after
  the content changes.
- **Recall is read from the schedule.** FSRS gives each reviewed card a chance of being
  recalled now (`scheduler.retrievability`). `recall.ts` averages it for a course or chapter,
  and an exam with `focus: 'weak'` picks questions in proportion to how likely they are to be
  missed (`src/features/quiz/weakness.ts`), from card recall and past exam answers.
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

Settings (theme, text size, daily new cards, recall target, exam defaults) live in `src/settings/store.ts`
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

## Design

The look is a forest: every screen sits in front of a real photograph of woodland, cards
are clean paper laid over it, actions are the vivid green of new leaves and sunlight gold
marks the highlights. The dark theme is the same forest at dusk. It suits any course, with a
leaning towards plant and farm subjects.

- **Tokens** (`src/ui/theme/tokens.ts`) hold every colour, radius, font and text size for
  both themes. Screens never write a colour by hand; course covers derive theirs from the
  course's own `color`.
- **The backdrop** (`src/ui/components/Scene.tsx`) is a real photograph in two lights.
  `Screen` lays it under its content, which scrolls over it while it stays still. Text and
  icons that sit straight on the photograph take the `adaptive` prop (they turn light, with
  a soft shadow, there and only there); anything inside a `Surface` or a `Sheet` is on paper
  and keeps its normal colours. Long reading (a chapter) always happens on a `Sheet`, never
  on the photograph, and an `EmptyState` puts itself on a card when it would otherwise sit
  on the photograph. `Screen` also keeps the top readable: a soft shade behind the content
  where the title sits, and a darker band over the content that appears only once the page
  is scrolled, so cards pass under the clock and the back button instead of through them.
- **Which photograph** is decided by `src/features/backdrop` and handed to `src/ui` through
  `SceneProvider` (ui never reads the settings itself). `photos.ts` lists the photographs in
  `assets/images/backdrops` (`<id>-light.jpg`, `<id>-dark.jpg`, `<id>-thumb.jpg`, and for
  wide windows `<id>-tablet-light.jpg`, `<id>-tablet-dark.jpg`).
  `rotation.ts` is the rule for the rotating mode: one photograph per calendar day, changing
  at midnight; the days go in rounds as long as the list, each round shows every photograph
  once in its own order, and no photograph comes two days in a row. It needs no storage: the
  day alone decides. `hooks.ts` follows the clock (midnight, and coming back to the app) and
  reads the two settings `backdropMode` (`rotate` or `fixed`) and `backdropPhoto`;
  `BackdropPicker` is the control on the Settings screen.
- **Adding or changing a photograph.** The files are made by `scripts/brand/backdrop.swift`
  (macOS, system frameworks only): it frames each source picture twice, tall for a phone and
  3:4 for a tablet, develops each once for day and once for dusk, and makes the small picture
  for the Settings screen. The phone pictures carry the shade of their top and bottom edges
  (where titles and the tab bar sit) in the picture itself; the tablet pictures carry none,
  because a tablet shows them whole when upright and as a band when on its side, so `Backdrop`
  lays that shade to the window. Its `PHOTOS` list names every source (all from Unsplash,
  under the Unsplash License) with its framing; the source pictures themselves are not kept
  in the repository. To add one: put the source in a folder as `<id>.jpg`, add a line to
  `PHOTOS`, run the script, then add the id to `BACKDROP_IDS` and `FILES` in `photos.ts` and
  its name to `backdrops` in `src/i18n/fa.ts`. In `photos.ts` a tablet picture may also give
  `focus` (which band of it a tablet on its side shows: 0 the top, 1 the bottom) and `shade`
  (a stronger shade under the titles where the sky is bright).
- **Phones and tablets share one layout system** (`src/ui/layout.tsx`). Everything follows the
  size of the app's window, not the kind of device, so turning a tablet or resizing its window
  lays the screens out again. A window is `compact` (under 600 points wide: every phone),
  `medium` (600 to 899: a small tablet, or a larger one upright) or `expanded` (900 and more).
  `useLayout()` gives the size and what follows from it: the screen padding (20/28/32), the gap
  between cards (16/18/20) and between columns (16/20/24), all from `tokens.ts`. On `medium`
  and `expanded` the type is a little larger (`roomyTypeScale`, about 8%), which `useTheme()`
  hands out by itself; `scaled()` is for the few boxes sized around a line of text. Nothing
  grows with the window beyond that: content stops at a column width instead.
  - `Screen` takes `width`: `reading` (720, text and forms), `narrow` (640, one card) or
    `wide` (1120, screens that lay themselves out in columns). The column stays centred and
    the photograph shows beside it.
  - `Columns` puts two parts side by side on `expanded` and one under the other elsewhere;
    `Grid` makes equal cells row by row. Screens choose how many cells from `layout.size`.
  - A reading `Sheet` reaches the edges of a window that is only a little wider than its
    column (`sheetBleed` in `Scene.tsx`), so a small tablet gets no thin strips of forest.
  - A picture in a lesson stops growing at a height and then sits centred at its own width
    (`RichContent`, `InteractiveFigure`); the full-screen viewer keeps a picture clear of its
    caption where the window has no room to spare.
  - A `Screen` footer never changes the size of the scroll view above it: the scroll view
    reaches down behind the footer and is cut off at the footer's top edge. (iOS moves the
    content of a scroll view that changes size, and the bar above it then looks scrolled.)
  - A page that fits its window does not scroll: `Screen` leaves the content at its own
    height. Only the screen that ends in a reading sheet (`footerSolid`) makes it as tall as
    the room it shows in, so the paper reaches the footer.
  - The phone stays upright and an iPad turns freely: `orientation: portrait` in `app.json`
    holds the phone, and with `supportsTablet` (and no `requireFullScreen`) the build allows
    an iPad all four ways. On Android the same setting asks for upright on every device.
    The tablet layouts have been checked on iPad only; Android tablets run the same code.
  - A study screen (a flashcard, an exam question) starts a little below the bar on a tall
    tablet window (`lowered()`), nearer the middle of the screen than the top.
  - The exam screens follow the same rules. The exams tab and the exam builder use `Columns`
    on `expanded`. The builder is a sheet on a phone and a page on a tablet (`exam/new` in
    `src/app/_layout.tsx`): a sheet on an iPad is a small window with a forest of its own.
    While an exam runs the question has paper of its own and the answers lie under it as
    cards; on a tablet on its side (`expanded` and wider than tall) the question sits beside
    its answers (`sideBySide` in `QuizItemView`). The result stays one reading column.
  - `EmptyState fill` is for an empty list among the cards of a column: as wide as they are.
- **Signature pieces** live in `src/ui/components`: `HeroCard`/`HeroChip` (a pane of green
  glass in front of the forest that opens a screen), `FieldPattern` (furrows, seedbed, rings,
  plots, terraces drawn with gradients), `SunDial` (a ring of rays for a share of work done),
  `IconTile`, `Ornament` and the leaf mark of `SectionHeader`. They are plain views: no extra
  native module.
- **A course's look is derived, not authored.** `src/features/library/courseArt.ts` picks a
  pattern from the course id and an emblem from keywords in its title (soil, water, chemistry,
  genetics, machinery, economics…), falling back to a sprout. A new course needs no design
  work; to give a subject its own emblem, add a line to the keyword table there.
- **Growth, not grades.** A card is a seed (new), a sprout (being learned) or grown
  (`src/features/flashcards/growth.ts`); the Today screen shows past study days as a field of
  plots (`src/features/stats/field.ts`). Both are read from existing progress tables.
- **Persian digits are never letter-spaced or tabular**, except in the exam timer.

## Extension points

### Add a course
Copy `content/courses/_template` (ignored by the build) to `content/courses/NN-name` with
the next number, give it a new `id`, and follow "افزودن درس جدید" in `content/README.md`.
No code changes are needed.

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
Implement the `Scheduler` interface in `src/features/flashcards/scheduler.ts` (including
`retrievability`, which recall stats and weak-spot exams read) and export it as `scheduler`.
Reviews go through `useScheduler()`, which builds one for the user's recall target
(`desiredRetention`). Each saved schedule records which scheduler wrote it; cards written by
another scheduler start fresh, and `review_log` keeps the full history if you want to replay it.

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
