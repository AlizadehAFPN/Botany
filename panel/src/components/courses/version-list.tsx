"use client";

import { HistoryIcon } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { republishVersion } from "@/lib/actions";
import { faBytes, faDateTime, faNumber } from "@/lib/format";
import type { VersionInfo } from "@/lib/types";

/** Every published version, newest first; an older one can be published again as the newest. */
export function VersionList({ courseId, versions }: { courseId: string; versions: VersionInfo[] }) {
  const [target, setTarget] = useState<VersionInfo | null>(null);

  if (versions.length === 0) {
    return <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">هنوز نسخه‌ای منتشر نشده است.</p>;
  }

  const latest = versions[0];
  return (
    <>
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="ps-4">نسخه</TableHead>
              <TableHead>زمان انتشار</TableHead>
              <TableHead className="hidden @2xl/main:table-cell">یادداشت</TableHead>
              <TableHead className="hidden text-center @xl/main:table-cell">سرفصل</TableHead>
              <TableHead className="hidden text-center @xl/main:table-cell">کارت</TableHead>
              <TableHead className="hidden text-center @3xl/main:table-cell">سوال</TableHead>
              <TableHead className="hidden @3xl/main:table-cell">حجم</TableHead>
              <TableHead className="pe-4">
                <span className="sr-only">کارها</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {versions.map((v) => {
              const sameAsLatest = v !== latest && v.contentHash === latest.contentHash;
              return (
                <TableRow key={v.version}>
                  <TableCell className="ps-4">
                    <span className="flex items-center gap-2">
                      <span className="font-medium tabular-nums">{faNumber(v.version)}</span>
                      {v === latest && <Badge className="bg-success-soft text-success">روی گوشی‌ها</Badge>}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{faDateTime(v.publishedAt)}</TableCell>
                  <TableCell className="hidden max-w-64 truncate @2xl/main:table-cell" title={v.note ?? undefined}>
                    {v.note ?? <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="hidden text-center tabular-nums @xl/main:table-cell">{faNumber(v.entry.chapters)}</TableCell>
                  <TableCell className="hidden text-center tabular-nums @xl/main:table-cell">{faNumber(v.entry.cards)}</TableCell>
                  <TableCell className="hidden text-center tabular-nums @3xl/main:table-cell">{faNumber(v.entry.questions)}</TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground @3xl/main:table-cell">{faBytes(v.entry.bytes)}</TableCell>
                  <TableCell className="pe-4 text-end">
                    {v !== latest && !sameAsLatest && (
                      <Button variant="ghost" size="sm" onClick={() => setTarget(v)}>
                        <HistoryIcon />
                        برگشت به این نسخه
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => !open && setTarget(null)}
        title={target ? `برگشت به نسخهٔ ${faNumber(target.version)}؟` : ""}
        description={
          <>
            محتوای نسخهٔ {target && faNumber(target.version)} با شمارهٔ {faNumber(latest.version + 1)} دوباره منتشر می‌شود و با همگام‌سازی بعدی به گوشی‌ها
            می‌رسد. پیش‌نویس فعلی دست نمی‌خورد. هر چه از آن زمان اضافه شده از گوشی‌ها برداشته می‌شود، ولی پیشرفت افراد روی آن‌ها می‌ماند.
          </>
        }
        confirm="انتشار دوباره"
        action={() => republishVersion(courseId, target!.version)}
        success="نسخه دوباره منتشر شد."
      />
    </>
  );
}
