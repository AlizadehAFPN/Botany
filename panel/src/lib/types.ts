/**
 * What the server's admin API answers (server/sync/README.md → "Admin panel and importer").
 * Draft shapes come from packages/content-core, shared with the server and the importer.
 */
import type { DraftCourse, DraftCourseRow } from "@core/draft";
import type { CatalogEntry } from "@core/snapshot";

export type { DraftCard, DraftChapter, DraftCourse, DraftCourseRow, DraftFigure, DraftImage, DraftQuestion, QuestionType } from "@core/draft";

export interface CourseSummary extends DraftCourseRow {
  counts: { chapters: number; cards: number; questions: number; images: number; enrolled: number };
  latest: { version: number; publishedAt: number; contentHash: string } | null;
  /** Edited after the latest publication, or never published. */
  unpublishedChanges: boolean;
}

export interface CourseDetail {
  draft: DraftCourse;
  /** Every course, chapter, card and question id ever published: these can be archived, never deleted. */
  published: string[];
}

export interface VersionInfo {
  version: number;
  contentHash: string;
  schemaVersion: number;
  entry: CatalogEntry;
  snapshotBytes: number;
  note: string | null;
  publishedAt: number;
}

export interface Account {
  id: string;
  label: string | null;
  disabled: boolean;
  /** May edit course content from the app (for now, a flashcard's question; published at once). */
  editor: boolean;
  createdAt: number;
  lastSeenAt: number | null;
}

export interface AccountSummary extends Account {
  courses: string[];
  stats: { cards: number; reviews: number; reviewsThisWeek: number; lastReviewAt: number | null; exams: number };
}

export interface AccountCourse {
  id: string;
  title: string;
  enrolled: boolean;
  enrolledAt: number | null;
  cards: { total: number; studied: number; due: number };
  chapters: { total: number; done: number };
  lastReviewAt: number | null;
}

export interface DayStat {
  /** Start of the day (Iran time) in UTC milliseconds. */
  date: number;
  reviews: number;
  newCards: number;
  again: number;
  minutes: number;
}

export interface ExamSummary {
  id: string;
  title: string;
  startedAt: number;
  finishedAt: number;
  score: number | null;
  correctCount: number | null;
  total: number;
}

export interface AccountDetail {
  account: Account;
  courses: AccountCourse[];
  days: DayStat[];
  exams: ExamSummary[];
}

export type Outcome = "correct" | "partial" | "wrong" | "skipped";

export interface ExamAnswer {
  position: number;
  source_id: string;
  /** JSON of the app's QuizResponse, or null when skipped. */
  response: string | null;
  outcome: Outcome;
  answered_at: number;
}

export interface ExamDetail extends ExamSummary {
  config: { chapterIds?: string[]; count?: number; timeLimit?: number; feedback?: "immediate" | "end"; focus?: "random" | "weak" };
  /** The app's QuizItem[], a snapshot taken when the exam was made. */
  items: unknown[];
  answers: ExamAnswer[];
}
