/** Numbers, dates and sizes in Persian, in Iran's time zone and calendar. */

const TIME_ZONE = "Asia/Tehran";

const integer = new Intl.NumberFormat("fa-IR");
const percent = new Intl.NumberFormat("fa-IR", { style: "percent", maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });

export const faNumber = (n: number) => integer.format(n);
export const faPercent = (ratio: number) => percent.format(ratio);
export const faDecimal = (n: number) => decimal.format(n);

/** Latin digits in a string (an id, a hash) written with Persian digits, for prose. */
export const faDigits = (s: string) => s.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);

const dateFormat = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: TIME_ZONE, day: "numeric", month: "long", year: "numeric" });
const shortDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: TIME_ZONE, day: "numeric", month: "long" });
const dateTime = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const weekday = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: TIME_ZONE, weekday: "long" });

export const faDate = (ms: number) => dateFormat.format(ms);
export const faShortDate = (ms: number) => shortDate.format(ms);
export const faDateTime = (ms: number) => dateTime.format(ms);
export const faWeekday = (ms: number) => weekday.format(ms);

const relative = new Intl.RelativeTimeFormat("fa", { numeric: "auto" });

/** "۵ دقیقه پیش", "دیروز", "۳ هفته پیش". `now` is passed in so a page renders one consistent moment. */
export function faAgo(ms: number, now: number): string {
  const seconds = Math.round((ms - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "همین الان";
  if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return relative.format(Math.round(seconds / 3600), "hour");
  if (abs < 7 * 86_400) return relative.format(Math.round(seconds / 86_400), "day");
  if (abs < 30 * 86_400) return relative.format(Math.round(seconds / (7 * 86_400)), "week");
  if (abs < 365 * 86_400) return relative.format(Math.round(seconds / (30 * 86_400)), "month");
  return relative.format(Math.round(seconds / (365 * 86_400)), "year");
}

export function faBytes(bytes: number): string {
  if (bytes < 1024) return `${faNumber(bytes)} بایت`;
  if (bytes < 1024 * 1024) return `${faDecimal(bytes / 1024)} کیلوبایت`;
  return `${faDecimal(bytes / (1024 * 1024))} مگابایت`;
}

/** A person's name as the panel shows it: their label, or a short form of their id. */
export const personName = (account: { id: string; label: string | null }) => account.label?.trim() || `بدون نام (${account.id.slice(0, 6)})`;
