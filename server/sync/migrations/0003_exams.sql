-- Finished exams, synced between an account's phones like the rest of its progress.
--
-- An exam is sent once it is finished and never changes after that, so it is stored whole:
-- its questions (a snapshot, so it stays readable after the content changes) and its answers.
-- Deleting an exam on one phone deletes it everywhere: the row stays as a tombstone
-- (deleted = 1, contents cleared) so the other phones learn of it when they pull.

CREATE TABLE exam_attempt (
  account_id    TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  id            TEXT NOT NULL,             -- made on the phone that took the exam
  title         TEXT,
  config        TEXT,                      -- JSON ExamConfig
  items         TEXT,                      -- JSON QuizItem[]
  answers       TEXT,                      -- JSON [{ position, source_id, response, outcome, answered_at }]
  started_at    INTEGER,
  finished_at   INTEGER,
  score         REAL,
  correct_count INTEGER,
  total         INTEGER,
  deleted       INTEGER NOT NULL DEFAULT 0,
  seq           INTEGER NOT NULL,
  PRIMARY KEY (account_id, id)
);
CREATE INDEX exam_attempt_seq ON exam_attempt (account_id, seq);
