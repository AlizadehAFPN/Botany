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
  Today's review covers every course; a course, a part or a chapter reviews just itself.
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

## Navigation

Four tabs answer four questions, and everything else is a page pushed on top of them.

| Tab | Question | Holds |
| --- | --- | --- |
| امروز (`(tabs)/index.tsx`) | What do I do now? | The day's sheet («برگِ امروز»): the step to take now with its one button, the day's short list, the exam countdown, this week's days; an unfinished exam; the courses as shelves |
| کتابخانه (`(tabs)/library.tsx`) | Where is the material? | Search, the courses, adding or removing a course |
| آزمون (`(tabs)/exams.tsx`) | How do I test myself? | A new exam, past attempts |
| پیشرفت (`(tabs)/progress.tsx`) | How am I doing? | Streak and today's numbers, the study field, card growth and recall, progress per course, exam average |

- **Settings and sync are pages, not tabs.** `TabActions` (`src/features/shell`) puts the same
  two round buttons beside every tab's title: sync (`SyncButton`: one tap syncs when
  connected, otherwise it opens `/sync`) and settings (`/settings`). The stack pages are
  `settings`, `sync`, `courses` and `search`; their titles are set in `src/app/_layout.tsx`.
- **One way down the material:** library → course (a shelf) → volume (a book opened) →
  chapter. A course's page (`course/[courseId].tsx`) is a bookshelf: its volumes stand on it
  (`Bookshelf`), the professor's notes as a spiral notebook, each book as a hardcover, the
  glossary as a booklet (`BookCover`, colors from `bookArt.ts`). What stands there is decided
  in `src/features/library/shelf.ts` (pure): the course's `books`, or, for a course that is
  not split into books, one volume made of the whole course (`WHOLE_COURSE`). A volume's page
  (`course/[courseId]/book/[bookId].tsx`) holds what is its own: its review (`BookStudy`),
  the chapter to read next in it, and its contents part by part.
- **A book opens and closes where it stands.** `useBookOpening` (`BookOpening.tsx`) draws the
  opening on the shelf's own screen: the tapped book lifts off the board, its cover turns on
  the bound edge (the right one, as Persian books open) and its first page grows into the
  window; only then is the volume's page pushed, with a fade. The open book stays under that
  page, so coming back (the back button, a swipe, or the end of a review started inside)
  plays the same thing backwards onto the same book. With reduce-motion on, the page is
  simply pushed.
- **The same three actions at every level.** Review, free practice and an exam are offered
  for a whole course (`StudyActions`, under the shelf when it has more than one volume) and
  for a volume (`BookStudy`); a chapter keeps its own two in its footer (its cards, a short
  quiz). What an action covers is a `Scope` (`src/catalog/scope.ts`): `all`, `course:<id>`,
  a book (with `core` for the notes without their helper cards: «فقط جزوه» beside «جامع»),
  `part:<courseId>:<index>` or `chapter:<id>`, carried in the route
  (`/review?scope=…&mode=due|all`, `/exam/new?scope=…`).
- **The day is planned in one place.** `src/features/today/plan.ts` (pure) turns what waits
  (cards due and new, a chapter to read, what was already done today) into the day's steps:
  reviews first, then one chapter; `useDay` feeds it and `DayLeaf` draws it. Reading across
  the library prefers the course whose exam comes first, and in a course its first volume
  (the notes).
- **A review can look back, and into the lesson.** `ReviewSession` keeps the answers of the
  session; «کارت قبلی» steps back through them (`peekOlder` / `peekNewer` in `queue.ts`),
  read-only, and returns to the waiting card without changing any rating or its timing. Once
  an answer shows, «دیدن در درس‌نامه» opens the card's chapter at the passage it comes from:
  `cardPlace` (`src/features/search/cardPlace.ts`, pure) picks the passage sharing the
  card's rarest words, and the chapter route takes it as `focus` with `peek`, which keeps
  that visit from counting as reading on.
- **"What do I read next" has one answer.** `nextReading` (`src/features/reader/next.ts`,
  pure) returns the chapter opened last and not finished, else the first unread one after
  it, else the first chapter. Today asks it for all courses (`useDay`) and a volume for its
  own chapters (`volumeReading`), by the same rule.
- **Free practice asks less.** It never touches the schedule, so `RatingBar` shows two
  answers there (knew it / did not) instead of the four that set the next review.
- **Search answers questions from the notes, offline** (`src/features/search/`, pure). A question in
  everyday words («هسته چند غشا داره») is matched against every passage of the chapter summaries
  (`passages.ts`: a paragraph, a list item, a callout, a table) and every card, ranked BM25-style with
  extra weight for what the question asks (a number, a definition, a function, what something is
  made of, who) in `answers.ts`. The answer opens the chapter at that passage: the route carries
  `focus` (`encodeTarget`), and `RichContent` scrolls it under the bar (`useReveal` from `Screen`)
  and lights it for a moment. `fold` makes Arabic and Persian spellings of a letter, digits,
  diacritics and half-spaces compare equal, and `persian.ts` reduces words to stems. A thing's
  scientific and Persian names (نوکلئوپلاسم / شیرهٔ هسته) count as one: `aliases.ts` reads the pairs
  the notes state themselves (brackets, «همان», «در کتاب اصلی: …», tables of names) plus a short
  common list, so new content brings its own names. Chapter titles are still found by `search.ts`.
  The index is built at runtime once per catalog; nothing is stored and no model is downloaded.
- **Text size is changed where reading happens:** the "Aa" button in a chapter's header
  edits the same `textScale` setting as the Settings page.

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

Optional, for one person with several phones. The sync page (`src/app/sync.tsx`, reached from
the sync button beside every tab's title or from Settings) takes the 24-character sync code;
entering the same code on another phone connects that one too.
The code is the only key: it is made by the server at runtime, kept in the phone's key-value
storage and stored on the server only as its SHA-256. No account, no e-mail.

- **What syncs:** `card_state`, `review_log` and `chapter_progress`. Exams and settings stay
  per phone.
- **When:** only when asked. The sync button beside every tab's title (`SyncButton.tsx`), the
  sync page (`SyncPanel.tsx`) and the courses page all call `runSync` (`runner.ts`), which
  runs one sync at a time; `status.ts` words the state shown next to those buttons.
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

### Editing a question from the app

A sync code the panel marks as editor («اجازهٔ ویرایش از اپ») gets a pencil beside a
flashcard's question (`useCanEdit`, `src/features/editing/access.ts`, which asks
`GET /v1/account` at most every ten minutes). `/edit-question?cardId=…` edits the question's
text as light Markdown (paragraphs, lists, bold, italic, links) with a preview; the card's
pictures stay where they are. `questionMarkdown` (`packages/content-core/src/question.ts`)
offers only questions it can write back exactly, so saving an unchanged text never alters a
card. Saving sends the text with the one the phone showed; the server publishes the change at
once as the course's next version and puts it in the draft too (`server/sync/src/editor.ts`).
The phone then patches its own copy of the course into that version (`installQuestionEdit`)
when it had the version the edit was made on, and otherwise syncs. Needs the internet.

### Asking about the notes

Every page has the same way to ask: a sparkles button at the top right, next to the back button
on a pushed page (`headerLeft` for the whole stack in `src/app/_layout.tsx`, which is the right
side in RTL) and beside the large title on a tab (`ScreenCorner` in `Screen`, provided by the
tabs layout), where it rides up with the title and then stays at the top on the canopy. It opens
`/ask` as a modal sheet over the page (`Screen sheet`: the sheet's header is measured, not
assumed). A page that is about something
in the notes says so with `useAskFocus` (`src/features/ask/focus.ts`): a chapter, the card on
screen in a review, a course. The button opens `/ask?chapterId=…` (or `cardId`, `courseId`) for
it, and plain `/ask`, about all the notes, from anywhere else.

That page is looked at first, but a question asked there need not be about it. `askAbout`
(`src/features/ask/context.ts`) sends each question with three things: `page`, the page in words;
`notes`, its notes whole (`chapterNotes` in `notes.ts`: the summary and its flashcards as
Markdown via `richTextToMarkdown`, with each figure's numbered labels, cards dropped from the end
past 60,000 characters; a card's page puts the card first, then its chapter; a course's lists its
chapters); and `related`, what the offline search (`findAnswers`) finds for the question in the
other chapters, each place headed by its chapter and course (12,000 characters beside a page,
30,000 with none). A follow-up with nothing to look for («بیشتر توضیح بده») is looked up by the
question before it, and the suggested questions about the page look up nothing else.
`POST /v1/ask` (`server/sync/src/ask.ts`) runs Workers AI `@cf/google/gemma-4-26b-a4b-it` with
thinking off, told that both parts are the student's notes: answer in Persian from the open page
first, else from the other places, naming the chapter, and mark only what is in neither
«تکمیلی». The answer streams back line by line; `answerBlocks` shows it with the same
`RichContent` as the notes. Conversations live in memory (`useAskStore`), one per chapter (a
card's review shares its chapter's), one per course and one about everything; the last five
exchanges go with each question. The model runs on the account's free daily allowance (10,000
neurons a day); when it is used up the server answers 429 `ai_limit` and the screen says when it
comes back (00:00 UTC). Needs the internet and a sync code.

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
  (`src/features/flashcards/growth.ts`); the Progress tab shows past study days as a field of
  plots (`src/features/stats/field.ts`, `StudyFieldCard`) and Today shows the current week of
  it, a leaf a day (`WeekLeaves`). Both are read from existing progress tables.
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
in `src/app/settings.tsx`. Bump `version` and handle `migrate` only if an existing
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
Create a file under `src/app/` (Expo Router). Tab roots use `<Screen tab title=…>` with
`accessory={<TabActions />}`, so sync and settings stay in the same place; stack screens use
`<Screen>` and set their header with `<Stack.Screen options={…} />` (a fixed title can go in
`src/app/_layout.tsx` instead). Before adding a tab, check that it answers a question the four
above do not.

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

`yarn run check` runs the content check, TypeScript (app, scripts and the sync server), ESLint,
Jest and the content compiler's Node tests (`yarn test:content`: they need the ESM-only Markdown
parser, which Jest cannot load). `scripts/` and `server/sync/` have their own `tsconfig.json`, so Node and Worker
globals never leak into app code. Storage tests run real SQL on Node's built-in SQLite
(`src/test/sqlite.ts`).

## Secrets

The app uses no API keys, tokens or `.env` files. Keep it that way: anything in a bundled file
ships in plain text inside the app binary, and Expo and EAS read a `.env` in the project
(`.gitignore` keeps it out of git; keep it out of the folder entirely). The sync server's
address and D1 database id are public identifiers. Cloudflare API tokens and R2 keys stay
outside the project (see `server/sync/README.md`).
