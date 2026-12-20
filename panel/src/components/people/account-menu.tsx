"use client";

import { BanIcon, CircleCheckIcon, EllipsisIcon, PencilIcon, PenLineIcon, PenOffIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { renameAccount, setAccountDisabled, setAccountEditor } from "@/lib/actions";

/** Rename someone, let them edit cards from the app (or not), or turn their code off (and on again). */
export function AccountMenu({
  accountId,
  name,
  label,
  disabled,
  editor,
}: {
  accountId: string;
  name: string;
  label: string;
  disabled: boolean;
  editor: boolean;
}) {
  const [dialog, setDialog] = useState<"rename" | "disable" | "editor" | null>(null);
  const [value, setValue] = useState(label);
  const [pending, start] = useTransition();

  function rename(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const result = await renameAccount(accountId, value);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("نام عوض شد.");
      setDialog(null);
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="کارهای دیگر" />}>
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem
            onClick={() => {
              setValue(label);
              setDialog("rename");
            }}
          >
            <PencilIcon />
            تغییر نام
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("editor")}>
            {editor ? <PenOffIcon /> : <PenLineIcon />}
            {editor ? "برداشتن اجازهٔ ویرایش" : "اجازهٔ ویرایش از اپ"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant={disabled ? "default" : "destructive"} onClick={() => setDialog("disable")}>
            {disabled ? <CircleCheckIcon /> : <BanIcon />}
            {disabled ? "فعال کردن دوباره" : "غیرفعال کردن کد"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dialog === "rename"} onOpenChange={(open) => !open && !pending && setDialog(null)}>
        <DialogContent className="sm:max-w-sm">
          <form onSubmit={rename} className="grid gap-5">
            <DialogHeader>
              <DialogTitle>تغییر نام</DialogTitle>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="account-label">نام</FieldLabel>
              <Input id="account-label" value={value} onChange={(e) => setValue(e.target.value)} maxLength={100} autoFocus />
            </Field>
            <DialogFooter>
              <Button type="submit" disabled={pending || value.trim() === label}>
                {pending && <Spinner />}
                ذخیره
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={dialog === "editor"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={editor ? `اجازهٔ ویرایش ${name} برداشته شود؟` : `${name} بتواند از داخل اپ ویرایش کند؟`}
        description={
          editor
            ? "دکمهٔ ویرایش از اپ او برداشته می‌شود. ویرایش‌هایی که تا حالا کرده سر جایشان می‌مانند."
            : "او می‌تواند متن سؤال فلش‌کارت‌ها را داخل اپ ویرایش کند. هر ویرایش همان لحظه در درس منتشر می‌شود و با همگام‌سازی بعدی به گوشی همه می‌رسد؛ چیزهایی که در پنل منتشرنشده مانده‌اند منتشر نمی‌شوند."
        }
        confirm={editor ? "برداشتن اجازه" : "دادن اجازه"}
        destructive={editor}
        action={() => setAccountEditor(accountId, !editor)}
        success={editor ? "اجازهٔ ویرایش برداشته شد." : "اجازهٔ ویرایش داده شد."}
      />

      <ConfirmDialog
        open={dialog === "disable"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={disabled ? `کد ${name} دوباره فعال شود؟` : `کد ${name} غیرفعال شود؟`}
        description={
          disabled
            ? "اپ او دوباره می‌تواند با همین کد همگام شود."
            : "اپ او دیگر نمی‌تواند همگام شود (مثلاً اگر کد لو رفته). هر چه روی گوشی‌اش هست می‌ماند و پیشرفتش روی سرور پاک نمی‌شود. هر وقت بخواهی دوباره فعال می‌شود."
        }
        confirm={disabled ? "فعال کردن" : "غیرفعال کردن"}
        destructive={!disabled}
        action={() => setAccountDisabled(accountId, !disabled)}
        success={disabled ? "کد فعال شد." : "کد غیرفعال شد."}
      />
    </>
  );
}
