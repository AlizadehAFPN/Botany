/** Number, date and duration formatting for the Persian UI. */

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Converts ASCII digits to Persian digits (and `.` in numbers to the Persian decimal separator). */
export function faDigits(value: string | number): string {
  return String(value)
    .replace(/(\d)\.(\d)/g, '$1٫$2')
    .replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

export function faNumber(value: number, maxFractionDigits = 0): string {
  const factor = 10 ** maxFractionDigits;
  return faDigits(Math.round(value * factor) / factor);
}

/** A download size: "۴٫۱ مگابایت", "۳۵۰ کیلوبایت". */
export function faSize(bytes: number): string {
  if (bytes >= 1_000_000) return `${faNumber(bytes / 1_000_000, bytes >= 10_000_000 ? 0 : 1)} مگابایت`;
  return `${faNumber(Math.max(1, bytes / 1000))} کیلوبایت`;
}

export function faPercent(ratio: number): string {
  return `${faNumber(ratio * 100)}٪`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "۱۰ دقیقه"، "۳ روز"، "۲ ماه" — used for "next review in …" labels. */
export function faInterval(ms: number): string {
  if (ms < MINUTE) return 'کمتر از ۱ دقیقه';
  if (ms < HOUR) return `${faNumber(ms / MINUTE)} دقیقه`;
  if (ms < DAY) return `${faNumber(ms / HOUR)} ساعت`;
  const days = ms / DAY;
  if (days < 30) return `${faNumber(days)} روز`;
  if (days < 365) return `${faNumber(days / 30, 1)} ماه`;
  return `${faNumber(days / 365, 1)} سال`;
}

/** mm:ss for timers. */
export function faClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return faDigits(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
}

let dateFormatter: Intl.DateTimeFormat | null | undefined;

/** A short Persian (Jalali) date; falls back to an ISO date if Intl is unavailable. */
export function faDate(timestamp: number): string {
  if (dateFormatter === undefined) {
    try {
      dateFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric' });
    } catch {
      dateFormatter = null;
    }
  }
  if (dateFormatter) return dateFormatter.format(new Date(timestamp));
  return faDigits(dayKey(timestamp));
}

const WEEKDAYS = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'] as const;

/** The Persian name of the day of the week. */
export function faWeekday(timestamp: number): string {
  return WEEKDAYS[new Date(timestamp).getDay()];
}

/** The current time in ms. Call it from event handlers and effects, never during render. */
export function timestamp(): number {
  return Date.now();
}

/** Local calendar day as YYYY-MM-DD — the unit for daily limits and streaks. */
export function dayKey(timestamp: number = Date.now()): string {
  const d = new Date(timestamp);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Cards scheduled for a day become due at this hour, device time. */
export const DAY_START_HOUR = 8;

/** `days` calendar days after `timestamp`'s local date, at `hour`:00 device time. */
export function localDayAt(timestamp: number, days: number, hour: number = DAY_START_HOUR): number {
  // setDate/setHours rather than adding 24h, so DST changes cannot shift the day or the hour.
  const d = new Date(timestamp);
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}

/** Whole calendar days from `from`'s local date to `to`'s local date (0 = same day, 1 = the next day). */
export function calendarDaysBetween(from: number, to: number): number {
  // Compare at noon, which a DST change can never push into another day.
  const a = new Date(from);
  a.setHours(12, 0, 0, 0);
  const b = new Date(to);
  b.setHours(12, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / DAY);
}

export function startOfDay(timestamp: number = Date.now()): number {
  const d = new Date(timestamp);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function endOfDay(timestamp: number = Date.now()): number {
  // setHours rather than +24h, so days with a DST change end at the right time.
  const d = new Date(timestamp);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

/** Consecutive days with activity, ending today (or yesterday if nothing has been done yet today). */
export function streakFromDays(days: readonly string[], today: number = Date.now()): number {
  const set = new Set(days);
  // Step with calendar arithmetic, not 24h, so DST changes cannot skip a day.
  const cursor = new Date(startOfDay(today));
  const previousDay = () => cursor.setDate(cursor.getDate() - 1);
  if (!set.has(dayKey(cursor.getTime()))) previousDay();
  let streak = 0;
  while (set.has(dayKey(cursor.getTime()))) {
    streak++;
    previousDay();
  }
  return streak;
}
