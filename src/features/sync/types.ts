/** Rows as they travel between the app and the sync server (column names match both databases). */

export interface SyncCard {
  card_id: string;
  due: number;
  scheduler: string;
  data: string;
  reps: number;
  lapses: number;
  last_review: number;
}

export interface SyncLog {
  uid: string;
  card_id: string;
  rating: number;
  was_new: number;
  reviewed_at: number;
  duration_ms: number | null;
}

export interface SyncChapter {
  chapter_id: string;
  opened_at: number | null;
  completed_at: number | null;
  completed_updated_at: number | null;
}

/** One answer of a synced exam. `response` is the stored JSON text, as in exam_answer. */
export interface SyncExamAnswer {
  position: number;
  source_id: string;
  response: string | null;
  outcome: 'correct' | 'partial' | 'wrong' | 'skipped';
  answered_at: number;
}

/** A finished exam, whole: it never changes once finished. config, items and answers are JSON text. */
export interface SyncExam {
  id: string;
  title: string;
  config: string;
  items: string;
  /** JSON SyncExamAnswer[]. */
  answers: string;
  started_at: number;
  finished_at: number;
  score: number | null;
  correct_count: number | null;
  total: number;
}

/** An exam as the server sends it: whole, or deleted (only its id; the other fields are null). */
export type PulledExam = (SyncExam & { deleted: 0 }) | ({ [K in keyof SyncExam]: K extends 'id' ? string : null } & { deleted: 1 });

export interface Changes {
  cards: SyncCard[];
  logs: SyncLog[];
  chapters: SyncChapter[];
  exams: SyncExam[];
  /** Ids of exams deleted on this phone. */
  exam_deletes: string[];
}

export interface PullPage {
  cards: SyncCard[];
  logs: SyncLog[];
  chapters: SyncChapter[];
  exams: PulledExam[];
  cursor: number;
  more: boolean;
}

/** The server's answer to a push: its state of the cards and chapters sent. */
export type Confirmed = Pick<Changes, 'cards' | 'chapters'>;

/** What the engine needs from the server; `api.ts` implements it over HTTP. */
export interface SyncApi {
  push(changes: Changes): Promise<Confirmed>;
  pull(after: number): Promise<PullPage>;
}

export function changeCount(changes: Changes | PullPage): number {
  const deletes = 'exam_deletes' in changes ? changes.exam_deletes.length : 0;
  return changes.cards.length + changes.logs.length + changes.chapters.length + changes.exams.length + deletes;
}
