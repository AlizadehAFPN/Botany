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

export interface Changes {
  cards: SyncCard[];
  logs: SyncLog[];
  chapters: SyncChapter[];
}

export interface PullPage extends Changes {
  cursor: number;
  more: boolean;
}

/** What the engine needs from the server; `api.ts` implements it over HTTP. */
export interface SyncApi {
  /** Sends changes; returns the server's state of the cards and chapters sent. */
  push(changes: Changes): Promise<Omit<Changes, 'logs'>>;
  pull(after: number): Promise<PullPage>;
}

export function changeCount(changes: Changes): number {
  return changes.cards.length + changes.logs.length + changes.chapters.length;
}
