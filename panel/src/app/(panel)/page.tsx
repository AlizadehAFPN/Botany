import { ActivityIcon, BookOpenIcon, ChevronLeftIcon, LayersIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { CourseStatus, CourseSwatch } from "@/components/course-status";
import { PageHeader } from "@/components/page-header";
import { StatCard, StatCardsSkeleton } from "@/components/stat-card";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { faAgo, faNumber, personName } from "@/lib/format";
import { api } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/session";
import { requestTime } from "@/lib/server/clock";

export const metadata = { title: "نمای کلی" };

export default function OverviewPage() {
  return (
    <>
      <PageHeader title="نمای کلی" description="درس‌ها و افراد، در یک نگاه." />
      <Suspense
        fallback={
          <div className="space-y-6">
            <StatCardsSkeleton />
            <div className="grid gap-6 @3xl/main:grid-cols-2">
              <Skeleton className="h-80 rounded-xl" />
              <Skeleton className="h-80 rounded-xl" />
            </div>
          </div>
        }
      >
        <Overview />
      </Suspense>
    </>
  );
}

async function Overview() {
  await requireAdmin();
  const [accounts, courses] = await Promise.all([api.accounts(), api.courses()]);
  const now = requestTime();

  const people = accounts.filter((a) => !a.disabled);
  const activeThisWeek = people.filter((a) => a.stats.reviewsThisWeek > 0).length;
  const reviewsThisWeek = people.reduce((sum, a) => sum + a.stats.reviewsThisWeek, 0);
  const offered = courses.filter((c) => c.latest && !c.archived);
  const waiting = courses.filter((c) => !c.archived && c.unpublishedChanges);
  const recent = [...accounts]
    .filter((a) => a.stats.lastReviewAt || a.lastSeenAt)
    .sort((a, b) => (b.stats.lastReviewAt ?? b.lastSeenAt ?? 0) - (a.stats.lastReviewAt ?? a.lastSeenAt ?? 0))
    .slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 @lg/main:grid-cols-2 @4xl/main:grid-cols-4">
        <StatCard
          icon={UsersIcon}
          label="افراد"
          value={faNumber(people.length)}
          hint={accounts.length > people.length ? `${faNumber(accounts.length - people.length)} نفر غیرفعال` : "همه فعال"}
        />
        <StatCard icon={ActivityIcon} label="فعال در این هفته" value={faNumber(activeThisWeek)} hint="دست‌کم یک مرور در ۷ روز گذشته" tone="blue" />
        <StatCard icon={LayersIcon} label="مرور در این هفته" value={faNumber(reviewsThisWeek)} hint="همهٔ افراد، ۷ روز گذشته" tone="gold" />
        <StatCard
          icon={BookOpenIcon}
          label="درس‌های در دسترس"
          value={faNumber(offered.length)}
          hint={waiting.length ? `${faNumber(waiting.length)} درس تغییر منتشرنشده دارد` : "همه به‌روز"}
          tone={waiting.length ? "clay" : "green"}
        />
      </div>

      <div className="grid gap-6 @3xl/main:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>فعالیت اخیر</CardTitle>
            <CardDescription>آخرین مرور یا همگام‌سازی هر نفر</CardDescription>
            <CardAction>
              <Link href="/people" className="text-sm text-primary hover:underline">
                همه
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent className="px-2">
            {recent.length === 0 ? (
              <p className="px-2 py-8 text-center text-sm text-muted-foreground">هنوز کسی چیزی مرور نکرده است.</p>
            ) : (
              <ul className="divide-y">
                {recent.map((a) => (
                  <li key={a.id}>
                    <Link href={`/people/${a.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-muted/60">
                      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
                        {personName(a).slice(0, 1)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{personName(a)}</span>
                        <span className="block text-xs text-muted-foreground">
                          {a.stats.lastReviewAt ? `آخرین مرور ${faAgo(a.stats.lastReviewAt, now)}` : `همگام‌سازی ${faAgo(a.lastSeenAt!, now)}`}
                        </span>
                      </span>
                      <span className="text-end text-sm tabular-nums">
                        {faNumber(a.stats.reviewsThisWeek)}
                        <span className="block text-xs text-muted-foreground">مرور این هفته</span>
                      </span>
                      <ChevronLeftIcon className="size-4 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>درس‌ها</CardTitle>
            <CardDescription>وضعیت انتشار و تعداد دانش‌آموزان</CardDescription>
            <CardAction>
              <Link href="/courses" className="text-sm text-primary hover:underline">
                همه
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent className="px-2">
            {courses.length === 0 ? (
              <p className="px-2 py-8 text-center text-sm text-muted-foreground">هنوز درسی نیست.</p>
            ) : (
              <ul className="divide-y">
                {courses.slice(0, 6).map((c) => (
                  <li key={c.id}>
                    <Link href={`/courses/${c.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-muted/60">
                      <CourseSwatch color={c.color} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{c.title}</span>
                        <span className="mt-1 block">
                          <CourseStatus course={c} />
                        </span>
                      </span>
                      <span className="text-end text-sm tabular-nums">
                        {faNumber(c.counts.enrolled)}
                        <span className="block text-xs text-muted-foreground">نفر</span>
                      </span>
                      <ChevronLeftIcon className="size-4 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
