"use client";

import { ArchiveIcon, ArchiveRestoreIcon, EllipsisIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { deleteCourse, setCourseArchived } from "@/lib/actions";

/** Archive, bring back, or (only if it was never published) delete a course. */
export function CourseMenu({ courseId, title, archived, canDelete }: { courseId: string; title: string; archived: boolean; canDelete: boolean }) {
  const [dialog, setDialog] = useState<"archive" | "delete" | null>(null);
  const close = (open: boolean) => !open && setDialog(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="کارهای دیگر" />}>
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onClick={() => setDialog("archive")}>
            {archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
            {archived ? "برگرداندن از بایگانی" : "بایگانی درس"}
          </DropdownMenuItem>
          {canDelete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setDialog("delete")}>
                <Trash2Icon />
                حذف پیش‌نویس
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={dialog === "archive"}
        onOpenChange={close}
        title={archived ? `«${title}» برگردد؟` : `«${title}» بایگانی شود؟`}
        description={
          archived
            ? "درس دوباره در فهرست درس‌های اپ دیده می‌شود و می‌شود منتشرش کرد."
            : "درس از فهرست درس‌های اپ برداشته می‌شود و کسی نمی‌تواند تازه در آن ثبت‌نام کند. کسانی که ثبت‌نام کرده‌اند آن را نگه می‌دارند. هر وقت بخواهی برمی‌گردد."
        }
        confirm={archived ? "برگرداندن" : "بایگانی"}
        action={() => setCourseArchived(courseId, !archived)}
        success={archived ? "درس برگشت." : "درس بایگانی شد."}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={close}
        title={`«${title}» حذف شود؟`}
        description="این درس هیچ‌وقت منتشر نشده است. پیش‌نویس با همهٔ سرفصل‌ها، کارت‌ها، سوال‌ها و عکس‌هایش برای همیشه پاک می‌شود و برنمی‌گردد."
        confirm="حذف برای همیشه"
        destructive
        action={() => deleteCourse(courseId)}
      />
    </>
  );
}
