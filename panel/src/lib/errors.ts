/** Persian messages for the server's error codes (server/sync/src: `HttpError(status, code)`). */
const MESSAGES: Record<string, string> = {
  id_taken: "این شناسه قبلاً استفاده شده است. شناسهٔ دیگری انتخاب کن.",
  published: "این درس منتشر شده و حذف‌شدنی نیست؛ می‌توانی بایگانی‌اش کنی.",
  course_not_found: "این درس پیدا نشد.",
  chapter_not_found: "این سرفصل پیدا نشد.",
  account_not_found: "این فرد پیدا نشد.",
  exam_not_found: "این آزمون پیدا نشد.",
  version_not_found: "این نسخه پیدا نشد.",
  card_not_found: "این کارت پیدا نشد؛ شاید جای دیگری حذف شده است. صفحه را تازه کن.",
  question_not_found: "این سوال پیدا نشد؛ شاید جای دیگری حذف شده است. صفحه را تازه کن.",
  image_not_found: "این عکس پیدا نشد؛ شاید حذف شده است. صفحه را تازه کن.",
  figure_not_found: "شماره‌های این عکس پیدا نشد.",
  not_an_image: "این فایل عکس نیست یا قالبش پشتیبانی نمی‌شود. JPG، PNG یا WebP بفرست.",
  sha256_mismatch: "عکس درست به سرور نرسید. دوباره بفرست.",
  key_in_other_course: "عکسی با همین نام در درس دیگری هست.",
  no_chapters: "این درس هنوز سرفصلی ندارد که گروه‌بندی شود.",
  not_enrollable: "فقط درس‌های منتشرشده و بایگانی‌نشده را می‌شود اضافه کرد.",
  version_conflict: "هم‌زمان نسخهٔ دیگری منتشر شد. صفحه را تازه کن و دوباره امتحان کن.",
  unchanged: "از آخرین انتشار تغییری نکرده است.",
  not_publishable: "این پیش‌نویس هنوز قابل انتشار نیست. دوباره «انتشار» را بزن تا مشکل‌ها را ببینی.",
  blob_missing: "بعضی عکس‌ها روی سرور نیستند. دوباره بارگذاری‌شان کن.",
  id_in_other_course: "بعضی شناسه‌ها قبلاً در درس دیگری منتشر شده‌اند.",
  content_hash_mismatch: "محتوای ساخته‌شده با اثرانگشتش جور نیست.",
  schema_version: "نسخهٔ قالب محتوا با سرور جور نیست. پنل را به‌روز کن.",
  would_drop_published: "این تغییر چیزی را که منتشر شده حذف می‌کند؛ به‌جایش بایگانی کن.",
  duplicate_id: "شناسهٔ تکراری.",
  too_large: "حجمش بیشتر از حد مجاز است.",
  bad_request: "مقداری که فرستاده شد درست نیست.",
  not_found: "پیدا نشد.",
  unauthorized: "پنل به سرور دسترسی ندارد: کلید ادمین را بررسی کن.",
  server_error: "سرور خطا داد. کمی بعد دوباره امتحان کن.",
};

const FIELDS: Record<string, string> = {
  id: "شناسه",
  title: "عنوان",
  subtitle: "زیرعنوان",
  kind: "نوع",
  color: "رنگ",
  label: "نام",
  description: "توضیح",
  source: "منبع",
  localId: "شناسهٔ سرفصل",
  section: "شمارهٔ بخش",
  summary: "متن سرفصل",
  front: "روی کارت",
  back: "پشت کارت",
  distractors: "گزینه‌های غلط",
  prompt: "متن سوال",
  options: "گزینه‌ها (دست‌کم دو گزینهٔ پُر)",
  answer: "جواب",
  type: "نوع سوال",
  file: "فایل",
  dir: "پوشهٔ عکس",
  radius: "اندازهٔ دایره",
  labels: "جای شماره‌ها",
  "labels.n": "شماره‌ها (تکراری یا نادرست)",
  "labels.name": "نام شماره‌ها (هیچ‌کدام نباید خالی باشد)",
};

export function errorMessage(code: string, detail?: unknown): string {
  if (code === "bad_request" && detail && typeof detail === "object" && "field" in detail) {
    const field = String((detail as { field: unknown }).field);
    return `مقدار «${FIELDS[field] ?? field}» درست نیست.`;
  }
  return MESSAGES[code] ?? `خطا: ${code}`;
}
