import { BookOpenIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { CourseOrder } from "@/components/courses/course-order";
import { NewCourseDialog } from "@/components/courses/new-course-dialog";
import { CourseStatus, CourseSwatch } from "@/components/course-status";
import { PageHeader } from "@/components/page-header";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { faDate, faNumber } from "@/lib/format";
import { api } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/session";

export const metadata = { title: "درس‌ها" };

export default function CoursesPage() {
  return (
    <>
      <PageHeader
        title="درس‌ها"
        description="ترتیب همین فهرست، ترتیب درس‌ها در فهرست درس‌های اپ است."
        actions={<NewCourseDialog />}
      />
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <CourseTable />
      </Suspense>
    </>
  );
}

async function CourseTable() {
  await requireAdmin();
  const courses = await api.courses();

  if (courses.length === 0) {
    return (
      <Empty className="rounded-xl border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <BookOpenIcon />
          </EmptyMedia>
          <EmptyTitle>هنوز درسی نیست</EmptyTitle>
          <EmptyDescription>با «درس تازه» اولین درس را بساز.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="ps-4">درس</TableHead>
            <TableHead className="hidden @xl/main:table-cell">وضعیت</TableHead>
            <TableHead className="hidden text-center @lg/main:table-cell">سرفصل</TableHead>
            <TableHead className="hidden text-center @lg/main:table-cell">کارت</TableHead>
            <TableHead className="hidden text-center @2xl/main:table-cell">سوال</TableHead>
            <TableHead className="hidden text-center @md/main:table-cell">افراد</TableHead>
            <TableHead className="hidden @3xl/main:table-cell">آخرین انتشار</TableHead>
            <TableHead className="w-20 pe-4">
              <span className="sr-only">ترتیب</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {courses.map((c, i) => (
            <TableRow key={c.id} className={c.archived ? "opacity-60" : undefined}>
              <TableCell className="ps-4">
                <Link href={`/courses/${c.id}`} className="group flex items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <CourseSwatch color={c.color} />
                  <span className="min-w-0">
                    <span className="block max-w-40 truncate font-medium group-hover:text-primary @3xl/main:max-w-72">{c.title}</span>
                    <span className="ltr-text block max-w-36 truncate text-end font-mono text-xs text-muted-foreground @md/main:max-w-none">{c.id}</span>
                    <span className="mt-1 block @xl/main:hidden">
                      <CourseStatus course={c} />
                    </span>
                  </span>
                </Link>
              </TableCell>
              <TableCell className="hidden @xl/main:table-cell">
                <CourseStatus course={c} />
              </TableCell>
              <TableCell className="hidden text-center tabular-nums @lg/main:table-cell">{faNumber(c.counts.chapters)}</TableCell>
              <TableCell className="hidden text-center tabular-nums @lg/main:table-cell">{faNumber(c.counts.cards)}</TableCell>
              <TableCell className="hidden text-center tabular-nums @2xl/main:table-cell">{faNumber(c.counts.questions)}</TableCell>
              <TableCell className="hidden text-center tabular-nums @md/main:table-cell">{faNumber(c.counts.enrolled)}</TableCell>
              <TableCell className="hidden text-muted-foreground @3xl/main:table-cell">{c.latest ? faDate(c.latest.publishedAt) : "—"}</TableCell>
              <TableCell className="pe-4">
                <CourseOrder id={c.id} title={c.title} first={i === 0} last={i === courses.length - 1} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
