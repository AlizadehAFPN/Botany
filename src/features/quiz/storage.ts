/** Persistence for exams (tables exam_attempt and exam_answer). */
import type { SQLiteDatabase } from 'expo-sqlite';

import { parseJson } from '@/db/database';
import { withWriteLock } from '@/db/writeLock';

import { grade, scoreAnswers } from './grading';
import type { AnswerRecord, Attempt, AttemptSummary, ExamConfig, Outcome, QuizItem, QuizResponse } from './types';
import type { AnswerHistory } from './weakness';

interface AttemptRow {
  id: string;
  title: string;
  config: string;
  items: string;
  started_at: number;
  finished_at: number | null;
  score: number | null;
  correct_count: number | null;
  total: number;
  answered: number;
  mock: string | null;
}

interface AnswerRow {
  position: number;
  response: string | null;
  outcome: Outcome;
  answered_at: number;
}

const SUMMARY_COLUMNS = `a.id, a.title, a.started_at, a.finished_at, a.score, a.correct_count, a.total,
  (SELECT COUNT(*) FROM exam_answer e WHERE e.attempt_id = a.id AND e.outcome != 'skipped') AS answered,
  json_extract(a.config, '$.mock') AS mock`;

function toSummary(row: Omit<AttemptRow, 'config' | 'items'>): AttemptSummary {
  return {
    id: row.id,
    title: row.title,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    score: row.score,
    correctCount: row.correct_count,
    total: row.total,
    answeredCount: row.answered,
    mock: typeof row.mock === 'string' ? row.mock : null,
  };
}

export async function createAttempt(
  db: SQLiteDatabase,
  attempt: { id: string; title: string; config: ExamConfig; items: QuizItem[]; startedAt: number },
): Promise<void> {
  await db.runAsync(
    'INSERT INTO exam_attempt (id, title, config, items, started_at, total) VALUES (?, ?, ?, ?, ?, ?)',
    attempt.id,
    attempt.title,
    JSON.stringify(attempt.config),
    JSON.stringify(attempt.items),
    attempt.startedAt,
    attempt.items.length,
  );
}

export async function loadAttempt(db: SQLiteDatabase, id: string): Promise<Attempt | null> {
  const row = await db.getFirstAsync<AttemptRow>(
    `SELECT a.config, a.items, ${SUMMARY_COLUMNS} FROM exam_attempt a WHERE a.id = ?`,
    id,
  );
  if (!row) return null;
  const answerRows = await db.getAllAsync<AnswerRow>(
    'SELECT position, response, outcome, answered_at FROM exam_answer WHERE attempt_id = ?',
    id,
  );
  const answers = new Map<number, AnswerRecord>(
    answerRows.map((a) => [
      a.position,
      { response: parseJson<QuizResponse | null>(a.response, null), outcome: a.outcome, answeredAt: a.answered_at },
    ]),
  );
  return {
    ...toSummary(row),
    config: parseJson<ExamConfig>(row.config, {} as ExamConfig),
    items: parseJson<QuizItem[]>(row.items, []),
    answers,
  };
}

export async function listAttempts(db: SQLiteDatabase, limit = 50): Promise<AttemptSummary[]> {
  const rows = await db.getAllAsync<Omit<AttemptRow, 'config' | 'items'>>(
    `SELECT ${SUMMARY_COLUMNS} FROM exam_attempt a ORDER BY a.started_at DESC LIMIT ?`,
    limit,
  );
  return rows.map(toSummary);
}

export async function saveAnswer(
  db: SQLiteDatabase,
  attemptId: string,
  position: number,
  item: QuizItem,
  response: QuizResponse | null,
  answeredAt: number,
): Promise<Outcome> {
  const outcome = grade(item, response);
  await db.runAsync(
    `INSERT INTO exam_answer (attempt_id, position, source_id, response, outcome, answered_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (attempt_id, position) DO UPDATE SET
       response = excluded.response, outcome = excluded.outcome, answered_at = excluded.answered_at`,
    attemptId,
    position,
    item.sourceId,
    response ? JSON.stringify(response) : null,
    outcome,
    answeredAt,
  );
  return outcome;
}

/** Grades the attempt from its stored answers and marks it finished. */
export async function finishAttempt(db: SQLiteDatabase, id: string, finishedAt: number): Promise<void> {
  const attempt = await loadAttempt(db, id);
  if (!attempt || attempt.finishedAt) return;
  const result = scoreAnswers(attempt.items, (i) => attempt.answers.get(i)?.response);
  await db.runAsync(
    'UPDATE exam_attempt SET finished_at = ?, score = ?, correct_count = ? WHERE id = ?',
    finishedAt,
    result.ratio,
    result.counts.correct,
    id,
  );
}

/** Every answered question's past exam answers, by bank question or card id. Skipped answers are left out. */
export async function loadAnswerHistory(db: SQLiteDatabase): Promise<Map<string, AnswerHistory>> {
  const rows = await db.getAllAsync<{ source_id: string; attempts: number; misses: number }>(
    `SELECT source_id, COUNT(*) AS attempts,
       SUM(CASE outcome WHEN 'wrong' THEN 1.0 WHEN 'partial' THEN 0.5 ELSE 0 END) AS misses
     FROM exam_answer WHERE outcome != 'skipped' GROUP BY source_id`,
  );
  return new Map(rows.map((r) => [r.source_id, { attempts: r.attempts, misses: r.misses }]));
}

/** Deletes an exam here, and (once synced) on the user's other phones. */
export async function deleteAttempt(db: SQLiteDatabase, id: string): Promise<void> {
  await withWriteLock(() =>
    db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM exam_attempt WHERE id = ?', id);
      await db.runAsync('INSERT INTO exam_deleted (id) VALUES (?) ON CONFLICT (id) DO UPDATE SET synced = 0', id);
    }),
  );
}
