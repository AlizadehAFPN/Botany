# Botany panel

The admin website for the app's server (`server/sync`). Persian, right to left, light and dark.
It talks to the server's admin API (`/admin/v1`) with the admin token; the browser never sees
the token. Next.js 16, shadcn/ui (Base UI), Tailwind 4. Hosted on Vercel.

| Page | What it does |
| --- | --- |
| Overview `/` | People, activity this week, recent activity, courses |
| Courses `/courses` | All courses in app order; new course; order arrows |
| Course `/courses/<id>` | Chapters in reading order (new chapter, order arrows, groups: start, rename, move; archive, delete a never-published one), versions (with "go back to this version"), course details; publish, archive, delete a never-published draft |
| Chapter `/courses/<id>/chapters/<chapter>` | Tabs (`?tab=`): text, cards, questions, images, details. Every edit is saved to the draft at once and reaches the phones with the next publish |
| People `/people` | Everyone with a sync code; invite (creates a code) |
| Person `/people/<id>` | 30-day review chart, per-course progress, enrol or remove a course, exams; rename, disable or enable the code |
| Exam `/people/<id>/exams/<examId>` | Each question with the person's answer and the right one |

Publishing compiles the draft in the panel with `packages/content-core` (the same compiler the
content files and the server use), shows errors, warnings and anything the new version removes,
and only then sends it. A course with no chapters cannot be published.

The header badge shows which server the panel is changing (production or staging).

## Editors

- **Text** (chapter summary, cards, questions) is the same Markdown as the content files, with a
  live preview drawn by the same compiler: `> [!تعریف] title` boxes, tables, `## headings`, lists,
  and images as `![caption](images/name.jpg)` relative to the chapter's folder. ⌘B, ⌘I, ⌘K,
  ⌘↵ (save; for a new card or question: save and open the next), ⌘S (save the text).
- **Cards**: front, back, tags, and the automatic multiple-choice question (off: the card is asked
  as a written answer; its own wrong options, or other cards' answers).
- **Questions**: multiple choice (one or more right options, shuffled or not), true/false, written
  answer; explanation and tags.
- Published items can be archived (and brought back), not deleted; never-published ones can be
  deleted. Cards and questions can move to another chapter, keeping their ids, so progress stays.
- **Images** are re-saved in the browser before sending (JPEG upright, camera data such as place
  removed, longest side at most 2400 px; at most 4 MB), stored by SHA-256 on the server, and shown
  through `/api/images/<sha256>`, which checks the sign-in and reads the server's
  `GET /admin/v1/images/:sha256`. Replacing an image keeps its address, so every text that shows it
  follows; numbered labels on it are scaled to the new size.
- **Numbered figures**: click each printed number on the image, name it, drag to adjust; the
  positions are kept in image pixels, as in the content files' `.labels.yml`.
- Leaving a page with unsaved text asks first.

## Sign-in

GitHub, only for the accounts in `PANEL_ADMINS`. The session is an encrypted cookie (no database)
that lasts 14 days. Every page and every action checks the account again on the server.

## Settings

Set these in Vercel (Project → Settings → Environment Variables). Never put them in this
repository or in a `.env` file inside it.

| Variable | Value |
| --- | --- |
| `SYNC_URL` | `https://botany-sync.morur-app.workers.dev` (production) |
| `ADMIN_TOKEN` | The Worker's admin token, from `~/.config/botany-sync/admin-production.env` |
| `PANEL_ADMINS` | GitHub usernames or numeric ids allowed in, comma separated |
| `AUTH_SECRET` | Encrypts the sign-in cookie: `openssl rand -base64 33` |
| `AUTH_GITHUB_ID` | Client ID of the GitHub OAuth app |
| `AUTH_GITHUB_SECRET` | Client secret of the GitHub OAuth app |

The build stops if `SYNC_URL` is missing. Changing a variable takes effect on the next deployment.

### GitHub OAuth app

GitHub → Settings → Developer settings → OAuth Apps → New OAuth App:

- Homepage URL: `https://<project>.vercel.app`
- Authorization callback URL: `https://<project>.vercel.app/api/auth/callback/github`

## Deploying

The Vercel project's **Root Directory** is `panel`, with "Include files outside the root
directory" on (the default), because the build reads `../packages/content-core`. `vercel.json`
installs the panel and points `packages/content-core/node_modules` at the panel's, so the shared
code uses the panel's locked `marked` and `zod`. `.vercelignore` at the repository root uploads
only `panel/` and `packages/`.

From the repository root:

```bash
npx vercel@latest deploy --prod
```

## On this computer

Against staging, with a sign-in button that skips GitHub (development only; production builds
never have it):

```bash
cd panel
npm ci
set -a; . ~/.config/botany-sync/panel-dev.env; set +a
ADMIN_TOKEN_FILE=~/.config/botany-sync/admin-staging.env PANEL_DEV_LOGIN=1 npx next dev --port 3100
```

`panel-dev.env` holds only `AUTH_SECRET`. Development uses staging unless `SYNC_URL` says
otherwise. `ADMIN_TOKEN_FILE` works only in development.

Checks: `npx tsc --noEmit`, `npm run lint`, and
`SYNC_URL=https://botany-sync-staging.morur-app.workers.dev npm run build`.
