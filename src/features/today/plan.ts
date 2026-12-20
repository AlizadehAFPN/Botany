/**
 * The day's sheet («برگِ امروز»): what there is to do today, in order, and how far along it is.
 * Pure; the Today screen draws what this says. Two steps make a day: reviewing the cards that
 * wait, and reading one new chapter (its cards join the reviews of the days after).
 */
import { calendarDaysBetween } from '@/lib/format';

export type StepKind = 'review' | 'read';

/**
 * `now`: the step to take next. `later`: still to do today, after it. `done`: finished today.
 * `extra`: finished today, with more on offer for whoever has time (another chapter).
 * `idle`: nothing of this kind to do today; it does not count as a step.
 */
export type StepState = 'now' | 'later' | 'done' | 'extra' | 'idle';

export interface DayInput {
  /** Cards a review would show now: those come due and the new ones today allows. */
  waiting: number;
  /** Cards reviewed since the start of today. */
  reviewed: number;
  /** Whether a chapter waits to be read. */
  hasReading: boolean;
  /** Chapters marked read since the start of today. */
  readToday: number;
}

export interface DayStep {
  kind: StepKind;
  state: StepState;
}

export interface DayPlan {
  /** Review, then reading: always in this order. */
  steps: DayStep[];
  /** The step to take now; null when the day's sheet is done (or empty). */
  current: StepKind | null;
  /** Which step of the day the current one is, from 1; and how many the day has. */
  position: number;
  total: number;
  /** 0..1: how much of today's work is done; cards count one by one. */
  progress: number;
  /** Everything that counted today is done, and something was. */
  finished: boolean;
}

export function dayPlan({ waiting, reviewed, hasReading, readToday }: DayInput): DayPlan {
  const review: StepState | 'todo' = waiting > 0 ? 'todo' : reviewed > 0 ? 'done' : 'idle';
  const read: StepState | 'todo' = readToday > 0 ? (hasReading ? 'extra' : 'done') : hasReading ? 'todo' : 'idle';

  // Reviews first: they are due today, and a memory left for tomorrow costs more than a chapter does.
  const current: StepKind | null = review === 'todo' ? 'review' : read === 'todo' ? 'read' : null;
  const settle = (kind: StepKind, state: StepState | 'todo'): DayStep => ({
    kind,
    state: state === 'todo' ? (kind === current ? 'now' : 'later') : state,
  });
  const steps = [settle('review', review), settle('read', read)];

  const counted = steps.filter((step) => step.state !== 'idle');
  const isDone = (step: DayStep) => step.state === 'done' || step.state === 'extra';
  const done = counted.filter(isDone).length;
  const shares = counted.map((step) => (isDone(step) ? 1 : step.kind === 'review' ? reviewed / (reviewed + waiting) : 0));
  return {
    steps,
    current,
    position: Math.min(counted.length, done + 1),
    total: counted.length,
    progress: counted.length > 0 ? shares.reduce((a, b) => a + b, 0) / counted.length : 0,
    finished: counted.length > 0 && done === counted.length,
  };
}

export interface ExamAhead {
  courseId: string;
  /** Calendar days from today; 0 on the day itself. */
  days: number;
}

/** The exam that comes first, among the courses on this phone; exams already sat do not count. */
export function nearestExam(courseIds: readonly string[], examStarts: ReadonlyMap<string, number>, now: number): ExamAhead | null {
  let nearest: ExamAhead | null = null;
  for (const courseId of courseIds) {
    const start = examStarts.get(courseId);
    if (start === undefined) continue;
    const days = calendarDaysBetween(now, start);
    if (days >= 0 && (nearest === null || days < nearest.days)) nearest = { courseId, days };
  }
  return nearest;
}

/** Courses in the order to study them: the soonest exam first; those without a date (or past it) after, as they were. */
export function byExam<T extends { id: string }>(courses: readonly T[], examStarts: ReadonlyMap<string, number>, now: number): T[] {
  const days = (course: T) => {
    const start = examStarts.get(course.id);
    const left = start === undefined ? -1 : calendarDaysBetween(now, start);
    return left >= 0 ? left : Number.POSITIVE_INFINITY;
  };
  return courses
    .map((course, i) => ({ course, i, left: days(course) }))
    .sort((a, b) => (a.left === b.left ? a.i - b.i : a.left < b.left ? -1 : 1))
    .map((entry) => entry.course);
}

/** Cards a minute, at an unhurried pace: enough to say "about ten minutes" on the day's sheet. */
const CARDS_PER_MINUTE = 4;

export function reviewMinutes(cards: number): number {
  return cards > 0 ? Math.max(1, Math.round(cards / CARDS_PER_MINUTE)) : 0;
}
