-- Progress synced between the user's phones. Each account is one sync code;
-- only the code's SHA-256 is stored, never the code itself.
--
-- `seq` orders changes for pulling: every push bumps the account's counter once
-- and stamps every row it changes with the new value. A push carries at most
-- 500 rows, so at most 500 rows share one seq.

CREATE TABLE account (
  id         TEXT PRIMARY KEY NOT NULL,   -- hex SHA-256 of the normalized sync code
  seq        INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Latest spaced-repetition state per card; the most recent review wins.
CREATE TABLE card_state (
  account_id  TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  card_id     TEXT NOT NULL,
  due         INTEGER NOT NULL,
  scheduler   TEXT NOT NULL,
  data        TEXT NOT NULL,
  reps        INTEGER NOT NULL,
  lapses      INTEGER NOT NULL,
  last_review INTEGER NOT NULL,
  seq         INTEGER NOT NULL,
  PRIMARY KEY (account_id, card_id)
);
CREATE INDEX card_state_seq ON card_state (account_id, seq);

-- Every review, from every phone. Rows never change once written.
CREATE TABLE review_log (
  account_id  TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  uid         TEXT NOT NULL,              -- random id made on the phone that reviewed
  card_id     TEXT NOT NULL,
  rating      INTEGER NOT NULL,
  was_new     INTEGER NOT NULL,
  reviewed_at INTEGER NOT NULL,
  duration_ms INTEGER,
  seq         INTEGER NOT NULL,
  PRIMARY KEY (account_id, uid)
);
CREATE INDEX review_log_seq ON review_log (account_id, seq);

-- Reading progress. opened_at: the latest wins. completed_at: the latest
-- change (marking or unmarking, by completed_updated_at) wins.
CREATE TABLE chapter_progress (
  account_id           TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  chapter_id           TEXT NOT NULL,
  opened_at            INTEGER,
  completed_at         INTEGER,
  completed_updated_at INTEGER,
  seq                  INTEGER NOT NULL,
  PRIMARY KEY (account_id, chapter_id)
);
CREATE INDEX chapter_progress_seq ON chapter_progress (account_id, seq);
