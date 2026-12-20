import { CalendarCheckIcon, ChevronLeftIcon, ClockIcon, LayersIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import { AccountMenu } from "@/components/people/account-menu";
import { ActivityChart } from "@/components/people/activity-chart";
import { AddCourse, EnrollmentToggle } from "@/components/people/enrollment-actions";
import { StatCard, StatCardsSkeleton } from "@/components/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { faAgo, faDate, faDateTime, faNumber, faPercent, personName } from "@/lib/format";
import { ApiError, api } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/session";
import { requestTime } from "@/lib/server/clock";
import type { DayStat } from "@/lib/types";

const DAY_MS = 86_400_000;
/** Iran is UTC+3:30 all year. */
const TEHRAN_OFFSET = 210 * 60_000;

async function load(accountId: string) {
  try {
    return await api.account(accountId);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: PageProps<"/people/[accountId]">) {
  const { accountId } = await params;
  await requireAdmin();
  const account = (await api.accounts()).find((a) => a.id === accountId);
  return { title: account ? personName(account) : "فرد" };
}

export default function PersonPage({ params }: PageProps<"/people/[accountId]">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-14 w-72 rounded-xl" />
          <StatCardsSkeleton />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      }
    >
      <Person params={params} />
    </Suspense>
  );
}

/** The last 30 days, every one of them (the server sends only days with reviews). */
function lastThirtyDays(days: DayStat[], now: number): { days: DayStat[]; today: number } {
  const today = Math.floor((now + TEHRAN_OFFSET) / DAY_MS) * DAY_MS - TEHRAN_OFFSET;
  const byDate = new Map(days.map((d) => [d.date, d]));
  return {
    today,
    days: Array.from({ length: 30 }, (_, i) => {
      const date = today - (29 - i) * DAY_MS;
      return byDate.get(date) ?? { date, reviews: 0, newCards: 0, again: 0, minutes: 0 };
    }),
  };
}

async function Person({ params }: { params: PageProps<"/people/[accountId]">["params"] }) {
  const { accountId } = await params;
  await requireAdmin();
  const [{ account, courses, days, exams }, allCourses, summaries] = await Promise.all([load(accountId), api.courses(), api.accounts()]);
  const now = requestTime();
  const name = personName(account);
  const month = lastThirtyDays(days, now);
  const reviews = month.days.reduce((s, d) => s + d.reviews, 0);
  const minutes = month.days.reduce((s, d) => s + d.minutes, 0);
  const newCards = month.days.reduce((s, d) => s + d.newCards, 0);
  const activeDays = month.days.filter((d) => d.reviews > 0).length;
  // The account's own count: it also covers cards of courses no longer listed here.
  const studied = summaries.find((a) => a.id === account.id)?.stats.cards ?? courses.reduce((s, c) => s + c.cards.studied, 0);
  const listed = new Set(courses.map((c) => c.id));
  const addable = allCourses.filter((c) => c.latest && !c.archived && !listed.has(c.id)).map((c) => ({ id: c.id, title: c.title }));
  const lastActive = Math.max(account.lastSeenAt ?? 0, ...courses.map((c) => c.lastReviewAt ?? 0));

  return (
    <>
      <PageHeader
        trail={[{ href: "/people", label: "افراد" }]}
        title={
          <span className="flex items-center gap-3">
            <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xl font-bold text-primary">{name.slice(0, 1)}</span>
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <span className="truncate">{name}</span>
                {account.disabled && <Badge variant="secondary">غیرفعال</Badge>}
                {account.editor && <Badge variant="outline">ویرایشگر</Badge>}
              </span>
              <span className="block text-sm font-normal text-muted-foreground">
                از {faDate(account.createdAt)} · {lastActive ? `آخرین فعالیت ${faAgo(lastActive, now)}` : "هنوز همگام نشده"}
              </span>
            </span>
          </span>
        }
        actions={<AccountMenu accountId={account.id} name={name} label={account.label ?? ""} disabled={account.disabled} editor={account.editor} />}
      />

      <div className="space-y-6">
        <div className="grid gap-4 @lg/main:grid-cols-2 @4xl/main:grid-cols-4">
          <StatCard icon={LayersIcon} label="کارت خوانده" value={faNumber(studied)} hint="همهٔ درس‌ها" />
          <StatCard icon={CalendarCheckIcon} label="روزهای فعال" value={`${faNumber(activeDays)} از ${faNumber(30)}`} hint="۳۰ روز گذشته" tone="blue" />
          <StatCard icon={SparklesIcon} label="کارت تازه" value={faNumber(newCards)} hint={`${faNumber(reviews)} مرور در ۳۰ روز`} tone="gold" />
          <StatCard icon={ClockIcon} label="زمان مطالعه" value={`${faNumber(minutes)} دقیقه`} hint="۳۰ روز گذشته" tone="clay" />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>فعالیت</CardTitle>
          </CardHeader>
          <CardContent>
            <ActivityChart days={month.days} today={month.today} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>درس‌ها</CardTitle>
            <CardDescription>پیشرفت در هر درس</CardDescription>
            <CardAction>
              <AddCourse accountId={account.id} courses={addable} />
            </CardAction>
          </CardHeader>
          <CardContent>
            {courses.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">در هیچ درسی ثبت‌نام نکرده است.</p>
            ) : (
              <ul className="divide-y">
                {courses.map((c) => {
                  const ratio = c.cards.total ? Math.min(1, c.cards.studied / c.cards.total) : 0;
                  return (
                    <li key={c.id} className="grid gap-x-6 gap-y-2 py-4 first:pt-0 last:pb-0 @2xl/main:grid-cols-[minmax(0,14rem)_1fr_auto] @2xl/main:items-center">
                      <div className="min-w-0">
                        <Link href={`/courses/${c.id}`} className="block truncate font-medium hover:text-primary">
                          {c.title}
                        </Link>
                        <div className="text-xs text-muted-foreground">
                          {c.enrolled ? (c.enrolledAt ? `ثبت‌نام ${faDate(c.enrolledAt)}` : "ثبت‌نام‌شده") : "از کتابخانه برداشته شده؛ پیشرفت مانده"}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm whitespace-nowrap tabular-nums">
                          {c.cards.total === 0 ? (
                            <span className="text-muted-foreground">این درس هنوز کارت ندارد</span>
                          ) : (
                            <>
                              {faNumber(c.cards.studied)} از {faNumber(c.cards.total)} کارت
                              <span className="text-muted-foreground"> ({faPercent(ratio)})</span>
                            </>
                          )}
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-primary/15" role="presentation">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${ratio * 100}%` }} />
                        </div>
                        <div className="mt-1.5 text-xs text-muted-foreground tabular-nums">
                          {faNumber(c.chapters.done)} از {faNumber(c.chapters.total)} سرفصل تمام‌شده
                          {c.cards.due > 0 && ` · ${faNumber(c.cards.due)} کارت موعد مرور`}
                          {c.lastReviewAt && ` · آخرین مرور ${faAgo(c.lastReviewAt, now)}`}
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <EnrollmentToggle accountId={account.id} courseId={c.id} title={c.title} enrolled={c.enrolled} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>آزمون‌ها</CardTitle>
            <CardDescription>{exams.length ? `${faNumber(exams.length)} آزمون تمام‌شده` : "هنوز آزمونی نداده است."}</CardDescription>
          </CardHeader>
          {exams.length > 0 && (
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="ps-6">آزمون</TableHead>
                    <TableHead className="hidden @2xl/main:table-cell">زمان</TableHead>
                    <TableHead className="text-center">نمره</TableHead>
                    <TableHead className="text-center">درست</TableHead>
                    <TableHead className="w-8 pe-6">
                      <span className="sr-only">باز کردن</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {exams.map((e) => (
                    <TableRow key={e.id} className="relative">
                      <TableCell className="ps-6">
                        <Link href={`/people/${account.id}/exams/${e.id}`} className="font-medium after:absolute after:inset-0 hover:text-primary">
                          {e.title}
                        </Link>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground @2xl/main:table-cell">{faDateTime(e.finishedAt)}</TableCell>
                      <TableCell className="text-center tabular-nums">{e.score === null ? "—" : faPercent(e.score)}</TableCell>
                      <TableCell className="text-center tabular-nums">
                        {e.correctCount === null ? "—" : `${faNumber(e.correctCount)} از ${faNumber(e.total)}`}
                      </TableCell>
                      <TableCell className="pe-6">
                        <ChevronLeftIcon className="size-4 text-muted-foreground" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          )}
        </Card>
      </div>
    </>
  );
}
