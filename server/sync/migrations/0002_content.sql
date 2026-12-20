-- Courses written in the admin panel, their published versions, and who studies which course.
--
-- The draft tables (course, chapter, card, question, image, figure) hold what is being
-- written. Publishing compiles a course and stores the result as an immutable file in R2
-- (courses/<id>/v<version>.json); course_version lists those files. The app only ever sees
-- published versions. Images are stored once in R2 under their SHA-256 (img/<sha256>).
--
-- Times are epoch milliseconds. Booleans are 0/1.

-- Accounts (sync codes) get a name for the panel, a switch to turn one off, and when it was last used.
ALTER TABLE account ADD COLUMN label TEXT;
ALTER TABLE account ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE account ADD COLUMN last_seen_at INTEGER;

CREATE TABLE course (
  id          TEXT PRIMARY KEY NOT NULL,   -- stable id; progress is stored against it
  title       TEXT NOT NULL,
  subtitle    TEXT,
  kind        TEXT NOT NULL DEFAULT 'course' CHECK (kind IN ('course', 'book')),
  source      TEXT,
  color       TEXT,
  description TEXT,                        -- Markdown
  asset_dir   TEXT NOT NULL,               -- images in the description are relative to it
  position    INTEGER NOT NULL,            -- order in the library
  parts       TEXT,                        -- JSON [{ title, chapters: [local id] }] or NULL
  archived    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL             -- latest change to the course or anything in it
);

CREATE TABLE chapter (
  course_id  TEXT NOT NULL REFERENCES course (id) ON DELETE CASCADE,
  local_id   TEXT NOT NULL,                -- full id is <course id>.<local id>
  title      TEXT NOT NULL,
  section    TEXT,
  summary    TEXT NOT NULL DEFAULT '',     -- Markdown
  asset_dir  TEXT NOT NULL,                -- images in this chapter's Markdown are relative to it
  position   INTEGER NOT NULL,
  archived   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (course_id, local_id)
);

CREATE TABLE card (
  id          TEXT PRIMARY KEY NOT NULL,   -- e.g. c-k3f9a2; review history is stored against it
  course_id   TEXT NOT NULL,
  chapter_id  TEXT NOT NULL,               -- local id
  position    INTEGER NOT NULL,
  front       TEXT NOT NULL,
  back        TEXT NOT NULL,
  distractors TEXT,                        -- JSON string[] or NULL
  tags        TEXT NOT NULL DEFAULT '[]',  -- JSON string[]
  quiz        INTEGER NOT NULL DEFAULT 1,
  archived    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  FOREIGN KEY (course_id, chapter_id) REFERENCES chapter (course_id, local_id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX card_chapter ON card (course_id, chapter_id, position);

CREATE TABLE question (
  id          TEXT PRIMARY KEY NOT NULL,   -- e.g. q-k3f9a2
  course_id   TEXT NOT NULL,
  chapter_id  TEXT NOT NULL,
  position    INTEGER NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('choice', 'truefalse', 'open')),
  prompt      TEXT NOT NULL,
  explanation TEXT,
  options     TEXT,                        -- JSON string[] (choice only)
  answer      TEXT NOT NULL,               -- JSON: option number(s) from 1, true/false, or Markdown
  shuffle     INTEGER NOT NULL DEFAULT 1,
  tags        TEXT NOT NULL DEFAULT '[]',
  archived    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  FOREIGN KEY (course_id, chapter_id) REFERENCES chapter (course_id, local_id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX question_chapter ON question (course_id, chapter_id, position);

-- Images by asset key (the path Markdown and published content refer to). The bytes are in R2.
CREATE TABLE image (
  key          TEXT PRIMARY KEY NOT NULL,
  course_id    TEXT NOT NULL REFERENCES course (id) ON DELETE CASCADE,
  sha256       TEXT NOT NULL,
  bytes        INTEGER NOT NULL,
  width        INTEGER NOT NULL,
  height       INTEGER NOT NULL,
  content_type TEXT NOT NULL,
  created_at   INTEGER NOT NULL
);
CREATE INDEX image_course ON image (course_id);
CREATE INDEX image_sha ON image (sha256);

-- Numbered badges of an interactive figure, keyed by the numbered image.
CREATE TABLE figure (
  image_key  TEXT PRIMARY KEY NOT NULL,
  course_id  TEXT NOT NULL REFERENCES course (id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  width      INTEGER NOT NULL,
  height     INTEGER NOT NULL,
  radius     REAL NOT NULL,
  labels     TEXT NOT NULL,                -- JSON [{ n, x, y, name }]
  updated_at INTEGER NOT NULL
);

-- Every published version of a course. The content itself is in R2.
CREATE TABLE course_version (
  course_id      TEXT NOT NULL REFERENCES course (id) ON DELETE CASCADE,
  version        INTEGER NOT NULL,
  content_hash   TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  entry          TEXT NOT NULL,            -- JSON CatalogEntry: what the course list shows
  snapshot_bytes INTEGER NOT NULL,
  note           TEXT,
  published_at   INTEGER NOT NULL,
  PRIMARY KEY (course_id, version)
);

-- Every course, chapter, card and question id that has ever been published. Progress may be
-- stored against these, so they can be archived but never deleted or reused.
CREATE TABLE published_item (
  kind          TEXT NOT NULL CHECK (kind IN ('course', 'chapter', 'card', 'question')),
  id            TEXT NOT NULL,
  course_id     TEXT NOT NULL,
  first_version INTEGER NOT NULL,
  PRIMARY KEY (kind, id)
);

-- Which courses each account studies. The app downloads these.
CREATE TABLE enrollment (
  account_id  TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  course_id   TEXT NOT NULL REFERENCES course (id) ON DELETE CASCADE,
  enrolled_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, course_id)
);
CREATE INDEX enrollment_course ON enrollment (course_id);

-- Reviews by time, for the panel's activity charts.
CREATE INDEX review_log_time ON review_log (account_id, reviewed_at);
