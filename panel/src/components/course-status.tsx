import { Badge } from "@/components/ui/badge";
import { faNumber } from "@/lib/format";
import type { CourseSummary } from "@/lib/types";

/** Where a course stands: archived, a draft never published, or published (and whether edits wait). */
export function CourseStatus({ course }: { course: Pick<CourseSummary, "archived" | "latest" | "unpublishedChanges"> }) {
  if (course.archived) return <Badge variant="secondary">بایگانی</Badge>;
  if (!course.latest) return <Badge className="bg-gold-soft text-gold">پیش‌نویس</Badge>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge className="bg-success-soft text-success">منتشرشده · نسخهٔ {faNumber(course.latest.version)}</Badge>
      {course.unpublishedChanges && <Badge className="bg-warning-soft text-warning">تغییر منتشرنشده</Badge>}
    </span>
  );
}

/** The course's own colour as a small square, as the app shows it. */
export function CourseSwatch({ color, size = "md" }: { color: string | null; size?: "sm" | "md" | "lg" }) {
  const box = size === "sm" ? "size-6 rounded-md" : size === "lg" ? "size-12 rounded-xl" : "size-9 rounded-lg";
  return (
    <span
      aria-hidden
      className={`${box} shrink-0 shadow-inner ring-1 ring-foreground/10`}
      style={{ background: `linear-gradient(135deg, ${color ?? "#4F7A3A"}, color-mix(in oklab, ${color ?? "#4F7A3A"} 60%, black))` }}
    />
  );
}
