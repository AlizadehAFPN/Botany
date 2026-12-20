import type { RichText } from '@/catalog/types';

/**
 * A question as it appears in an exam. It is a self-contained snapshot (stored
 * with the attempt), so history stays readable even after the content changes.
 *
 * To add a new kind: add it here, then handle it in grading.ts, materialize.ts
 * and components/QuizItemView.tsx — TypeScript will point at every switch that needs it.
 */
interface QuizItemBase {
  /** Id of the bank question, or of the flashcard it was generated from. */
  sourceId: string;
  origin: 'bank' | 'card';
  chapterId: string;
  prompt: RichText;
  explanation: RichText;
}

export type ChoiceItem = QuizItemBase & { kind: 'choice'; options: RichText[]; correct: number[] };
export type TrueFalseItem = QuizItemBase & { kind: 'truefalse'; answer: boolean };
/** A written question. `key`, when there is one, lists the points a full answer makes; the answer is then marked by ticking them. */
export type OpenItem = QuizItemBase & { kind: 'open'; answer: RichText; key?: RichText[] };

export type QuizItem = ChoiceItem | TrueFalseItem | OpenItem;
export type QuizItemKind = QuizItem['kind'];

export type SelfGrade = 'correct' | 'partial' | 'wrong';

export type QuizResponse =
  | { kind: 'choice'; selected: number[] }
  | { kind: 'truefalse'; value: boolean }
  /** `ticks`: the key points the answer made (indexes into the item's key), when it was marked by them. */
  | { kind: 'open'; selfGrade: SelfGrade; ticks?: number[] };

export type Outcome = 'correct' | 'partial' | 'wrong' | 'skipped';

/**
 * How the questions are picked: `random` gives every question the same chance; `weak`
 * favours cards likely to be forgotten and questions answered wrong before (weakness.ts).
 */
export type ExamFocus = 'random' | 'weak';

export interface ExamConfig {
  chapterIds: string[];
  count: number;
  sources: { bank: boolean; cards: boolean };
  /** Missing in exams made before it existed, which were all random. */
  focus?: ExamFocus;
  /** Minutes; 0 means no limit. */
  timeLimit: number;
  /** Show right/wrong after each question, or only at the end. */
  feedback: 'immediate' | 'end';
  seed: number;
  /** Set when the exam re-asks the mistakes of an earlier attempt. */
  retryOf?: string;
  /** Set on a mock exam («امتحان آزمایشی»): the scope of the volume it was made for, e.g. `book:<course>:jozve`. */
  mock?: string;
}

export interface AnswerRecord {
  response: QuizResponse | null;
  outcome: Outcome;
  answeredAt: number;
}

export interface AttemptSummary {
  id: string;
  title: string;
  /** The volume's scope, for a mock exam (ExamConfig.mock); null for any other exam. */
  mock: string | null;
  startedAt: number;
  finishedAt: number | null;
  score: number | null;
  correctCount: number | null;
  total: number;
  answeredCount: number;
}

export interface Attempt extends AttemptSummary {
  config: ExamConfig;
  items: QuizItem[];
  answers: Map<number, AnswerRecord>;
}
