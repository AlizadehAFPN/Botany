/**
 * Studying toward an exam date. Pure functions, used by the queue and the review session.
 *
 * FSRS times each review for long-term memory and knows nothing about an exam, so it may
 * schedule a card weeks past it. For a course with an exam date:
 *
 * - Final review days: the FINAL_REVIEW_DAYS days that end LAST_REVIEW_GAP days before the
 *   exam (the day before the exam stays free for weak points). A review that would fall
 *   after them lands on one of them instead, picked by the card's id so the cards spread
 *   over those mornings rather than all falling on one.
 * - A card answered on or after the first final review day has had its last review before
 *   the exam; FSRS's own date is kept, so it is not shown again and again in the final days.
 * - Applied when a card is answered, and when the schedule is read: a card scheduled before
 *   this existed (or before the exam date was set) moves the same way, without rewriting
 *   anything stored.
 * - Once the exam has started, nothing changes: FSRS goes on as usual.
 *
 * New cards: each day a course with an exam date lets in enough to have every card of its
 * read chapters seen before the last REVIEW_ONLY_DAYS days, and at least MIN_NEW_PER_DAY, so
 * a chapter just read starts at once; never more than the user's daily setting.
 */
import { calendarDaysBetween, localDayAt } from '@/lib/format';

import { scheduler, type CardSchedule } from './scheduler';

export const FINAL_REVIEW_DAYS = 4;
/** The last final review day is this many days before the exam. */
export const LAST_REVIEW_GAP = 2;
/** The last days before the exam bring no new cards beyond the daily setting's share. */
export const REVIEW_ONLY_DAYS = 7;
export const MIN_NEW_PER_DAY = 30;

/** Local midnight of an exam date written 'YYYY-MM-DD', or null if it is not one. */
export function examStartOf(date: string | undefined): number | null {
  const m = date ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

/** 8:00 on each final review day, earliest first. */
export function finalReviewDays(examStart: number): number[] {
  const first = LAST_REVIEW_GAP + FINAL_REVIEW_DAYS - 1;
  return Array.from({ length: FINAL_REVIEW_DAYS }, (_, i) => localDayAt(examStart, -(first - i)));
}

/** A stable spread of card ids over `n` slots. */
function slotOf(cardId: string, n: number): number {
  let h = 5381;
  for (let i = 0; i < cardId.length; i++) h = ((h << 5) + h + cardId.charCodeAt(i)) | 0;
  return Math.abs(h) % n;
}

/**
 * When a card is due, given the exam: `schedule.due`, or one of the final review days if
 * that would come after them. `earliest` is the first time the result may take (tomorrow
 * at 8:00 when the card has just been answered; omitted when reading the schedule, where a
 * day already past simply means the card is due).
 */
export function dueBeforeExam(
  cardId: string,
  schedule: CardSchedule,
  examStart: number | null,
  now: number,
  earliest = Number.NEGATIVE_INFINITY,
): number {
  if (examStart === null || now >= examStart || scheduler.isLearning(schedule)) return schedule.due;
  const days = finalReviewDays(examStart);
  if (schedule.lastReview !== null && schedule.lastReview >= days[0]) return schedule.due;
  if (schedule.due <= days[days.length - 1]) return schedule.due;
  const open = days.filter((d) => d >= earliest);
  return open.length > 0 ? open[slotOf(cardId, open.length)] : schedule.due;
}

/** A just-answered card's schedule with its due date kept before the exam (see above). */
export function scheduleBeforeExam(cardId: string, schedule: CardSchedule, examStart: number | null, now: number): CardSchedule {
  const due = dueBeforeExam(cardId, schedule, examStart, now, localDayAt(now, 1));
  return due === schedule.due ? schedule : { ...schedule, due };
}

/** Card states as the queue should see them: each due date moved before its course's exam. */
export function statesBeforeExams(
  states: ReadonlyMap<string, CardSchedule>,
  examStartOfCard: (cardId: string) => number | null,
  now: number,
): Map<string, CardSchedule> {
  const out = new Map<string, CardSchedule>();
  for (const [id, schedule] of states) {
    const due = dueBeforeExam(id, schedule, examStartOfCard(id), now);
    out.set(id, due === schedule.due ? schedule : { ...schedule, due });
  }
  return out;
}

/**
 * New cards a course with an exam may let in today, before counting those already let in:
 * `waiting` is the course's never-seen cards in read chapters plus the ones introduced today.
 */
export function newCardsQuota(waiting: number, examStart: number, now: number, perDay: number): number {
  const days = calendarDaysBetween(now, localDayAt(examStart, -REVIEW_ONLY_DAYS));
  if (days <= 0 || now >= examStart) return perDay;
  return Math.min(perDay, Math.max(MIN_NEW_PER_DAY, Math.ceil(waiting / days)));
}
