/** Human-readable "when" texts for the review schedule, all on the device's clock. */
import { t } from '@/i18n/fa';
import { calendarDaysBetween, faDigits, faInterval } from '@/lib/format';

import { comesBackInSession } from './queue';
import type { CardSchedule } from './scheduler';

const DAY = 86_400_000;

/** Under a rating button: when that answer brings the card back ("همین جلسه"، "فردا"، "۳ روز"). */
export function nextReviewLabel(next: CardSchedule, now: number): string {
  if (comesBackInSession(next, now)) return t.review.sameSession;
  const days = calendarDaysBetween(now, next.due);
  if (days <= 0) return faInterval(next.due - now);
  if (days === 1) return t.review.tomorrow;
  return faInterval(days * DAY);
}

function clock(timestamp: number): string {
  const d = new Date(timestamp);
  return faDigits(`${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`);
}

/** When the next review is ready: "۸ دقیقه دیگر"، "فردا، ساعت ۸:۰۰"، "۳ روز دیگر، ساعت ۸:۰۰". */
export function nextDueText(due: number, now: number): string {
  const days = calendarDaysBetween(now, due);
  if (days <= 0) return t.review.inTime(faInterval(Math.max(0, due - now)));
  if (days === 1) return t.review.tomorrowAt(clock(due));
  return t.review.inDaysAt(days, clock(due));
}
