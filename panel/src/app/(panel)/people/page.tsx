import { ChevronLeftIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import { InviteDialog } from "@/components/people/invite-dialog";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { faAgo, faDate, faNumber, personName } from "@/lib/format";
import { api } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/session";
import { requestTime } from "@/lib/server/clock";

export const metadata = { title: "افراد" };

export default function PeoplePage() {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader title="افراد" description="هر کس یک کد همگام‌سازی دارد؛ پیشرفتش با همان کد روی سرور است." />
          <Skeleton className="h-96 rounded-xl" />
        </>
      }
    >
      <People />
    </Suspense>
  );
}

async function People() {
  await requireAdmin();
  const [accounts, courses] = await Promise.all([api.accounts(), api.courses()]);
  const now = requestTime();
  const offered = courses.filter((c) => c.latest && !c.archived).map((c) => ({ id: c.id, title: c.title }));
  const titles = new Map(courses.map((c) => [c.id, c.title]));
  const lastActive = (a: (typeof accounts)[number]) => Math.max(a.stats.lastReviewAt ?? 0, a.lastSeenAt ?? 0);
  const sorted = [...accounts].sort((a, b) => Number(a.disabled) - Number(b.disabled) || lastActive(b) - lastActive(a));

  return (
    <>
      <PageHeader
        title="افراد"
        description="هر کس یک کد همگام‌سازی دارد؛ پیشرفتش با همان کد روی سرور است."
        actions={<InviteDialog courses={offered} />}
      />
      {accounts.length === 0 ? (
        <Empty className="rounded-xl border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon />
            </EmptyMedia>
            <EmptyTitle>هنوز کسی نیست</EmptyTitle>
            <EmptyDescription>با «دعوت» برای کسی کد بساز.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="ps-4">نام</TableHead>
                <TableHead className="hidden @2xl/main:table-cell">درس‌ها</TableHead>
                <TableHead className="text-center">کارت خوانده</TableHead>
                <TableHead className="hidden text-center @md/main:table-cell">مرور این هفته</TableHead>
                <TableHead className="hidden @3xl/main:table-cell">آخرین فعالیت</TableHead>
                <TableHead className="w-8 pe-4">
                  <span className="sr-only">باز کردن</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((a) => {
                const active = lastActive(a);
                return (
                  <TableRow key={a.id} className={`relative ${a.disabled ? "opacity-60" : ""}`}>
                    <TableCell className="ps-4">
                      <Link
                        href={`/people/${a.id}`}
                        className="flex items-center gap-3 rounded-md outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
                          {personName(a).slice(0, 1)}
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="max-w-32 truncate font-medium @md/main:max-w-48">{personName(a)}</span>
                            {a.disabled && <Badge variant="secondary">غیرفعال</Badge>}
                            {a.editor && <Badge variant="outline">ویرایشگر</Badge>}
                          </span>
                          <span className="block text-xs text-muted-foreground">از {faDate(a.createdAt)}</span>
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="hidden max-w-56 @2xl/main:table-cell">
                      {a.courses.length === 0 ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <span className="block truncate text-sm">{a.courses.map((id) => titles.get(id) ?? id).join("، ")}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center tabular-nums">{faNumber(a.stats.cards)}</TableCell>
                    <TableCell className="hidden text-center tabular-nums @md/main:table-cell">{faNumber(a.stats.reviewsThisWeek)}</TableCell>
                    <TableCell className="hidden text-muted-foreground @3xl/main:table-cell">{active ? faAgo(active, now) : "هنوز نه"}</TableCell>
                    <TableCell className="pe-4">
                      <ChevronLeftIcon className="size-4 text-muted-foreground" />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
