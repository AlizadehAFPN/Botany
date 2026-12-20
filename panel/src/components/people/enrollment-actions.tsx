"use client";

import { LogOutIcon, PlusIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { setEnrollment } from "@/lib/actions";

/** Take someone out of a course (progress stays), or put them back in. */
export function EnrollmentToggle({ accountId, courseId, title, enrolled }: { accountId: string; courseId: string; title: string; enrolled: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();

  if (!enrolled) {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await setEnrollment(accountId, courseId, true);
            if (result.ok) toast.success(`«${title}» دوباره به کتابخانه‌اش اضافه شد.`);
            else toast.error(result.error);
          })
        }
      >
        {pending ? <Spinner /> : <PlusIcon />}
        ثبت‌نام دوباره
      </Button>
    );
  }

  return (
    <>
      <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setConfirming(true)}>
        <LogOutIcon className="rtl:-scale-x-100" />
        حذف از کتابخانه
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`«${title}» از کتابخانه‌اش برداشته شود؟`}
        description="با همگام‌سازی بعدی، درس از گوشی‌اش برداشته می‌شود. پیشرفتش روی سرور می‌ماند و اگر دوباره ثبت‌نام کند برمی‌گردد."
        confirm="برداشتن"
        destructive
        action={() => setEnrollment(accountId, courseId, false)}
        success="درس برداشته شد."
      />
    </>
  );
}

/** Put someone in a course they have never studied. */
export function AddCourse({ accountId, courses }: { accountId: string; courses: { id: string; title: string }[] }) {
  const [pending, start] = useTransition();
  if (courses.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" disabled={pending} />}>
        {pending ? <Spinner /> : <PlusIcon />}
        افزودن درس
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {courses.map((c) => (
          <DropdownMenuItem
            key={c.id}
            onClick={() =>
              start(async () => {
                const result = await setEnrollment(accountId, c.id, true);
                if (result.ok) toast.success(`«${c.title}» با همگام‌سازی بعدی به گوشی‌اش می‌رسد.`);
                else toast.error(result.error);
              })
            }
          >
            {c.title}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
