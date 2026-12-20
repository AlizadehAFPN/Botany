"use client";

import { CheckIcon, CopyIcon, KeyRoundIcon, UserPlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { createInvite } from "@/lib/actions";

/** "ABCD-EFGH-…", as the app shows and accepts it. */
const formatCode = (code: string) => code.match(/.{1,4}/g)?.join("-") ?? code;

/**
 * A new person: a name for the panel, the courses they start with, and a sync code shown
 * once. The server keeps only a hash of the code, so it cannot be shown again.
 */
export function InviteDialog({ courses }: { courses: { id: string; title: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [created, setCreated] = useState<{ code: string; id: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  function reset() {
    setLabel("");
    setChosen([]);
    setCreated(null);
    setCopied(false);
  }

  function close() {
    setOpen(false);
    if (created) router.push(`/people/${created.id}`);
    reset();
  }

  function onOpenChange(next: boolean) {
    if (next) return setOpen(true);
    // While the code is on screen and not copied, only the explicit button closes: it will not be shown again.
    if (created && !copied) return;
    close();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) return;
    start(async () => {
      const result = await createInvite(label, chosen);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setCreated(result.value);
    });
  }

  async function copy() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(formatCode(created.code));
      setCopied(true);
      toast.success("کد کپی شد.");
    } catch {
      toast.error("کپی نشد؛ کد را دستی انتخاب و کپی کن.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} disablePointerDismissal={!!created}>
      <DialogTrigger render={<Button />}>
        <UserPlusIcon />
        دعوت
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" showCloseButton={!created}>
        {created ? (
          <div className="grid gap-5">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <KeyRoundIcon className="size-5 text-primary" />
                کد {label.trim()}
              </DialogTitle>
              <DialogDescription>
                این کد را برایش بفرست. در اپ: تنظیمات ← همگام‌سازی ← «کد دعوت» ← اتصال.
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-xl bg-muted p-4 text-center">
              <code dir="ltr" className="block font-mono text-lg font-semibold tracking-wider break-all select-all">
                {formatCode(created.code)}
              </code>
            </div>
            <p className="rounded-lg bg-warning-soft p-3 text-sm text-warning">
              این کد فقط همین یک بار دیده می‌شود. مثل رمز است: هر کس داشته باشد به پیشرفت او دسترسی دارد. اگر گم شد، یک کد تازه بساز و این حساب را غیرفعال کن.
            </p>
            <DialogFooter className="gap-2">
              <Button onClick={copy} variant={copied ? "outline" : "default"}>
                {copied ? <CheckIcon /> : <CopyIcon />}
                {copied ? "کپی شد" : "کپی کد"}
              </Button>
              <Button
                variant="ghost"
                onClick={close}
              >
                برداشتم، ببند
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-5">
            <DialogHeader>
              <DialogTitle>دعوت یک نفر</DialogTitle>
              <DialogDescription>یک کد همگام‌سازی تازه ساخته می‌شود. با آن، اپ او به سرور وصل می‌شود.</DialogDescription>
            </DialogHeader>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="invite-label">نام</FieldLabel>
                <Input id="invite-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="مثلاً سارا" autoFocus required maxLength={100} />
                <FieldDescription>فقط در پنل دیده می‌شود.</FieldDescription>
              </Field>
              {courses.length > 0 && (
                <FieldSet>
                  <FieldLegend variant="label">درس‌های اول کار</FieldLegend>
                  <FieldDescription>بعداً خودش هم می‌تواند از فهرست درس‌های اپ ثبت‌نام کند.</FieldDescription>
                  <div className="grid gap-2">
                    {courses.map((c) => (
                      <Field key={c.id} orientation="horizontal">
                        <Checkbox
                          id={`invite-course-${c.id}`}
                          checked={chosen.includes(c.id)}
                          onCheckedChange={(checked) => setChosen((list) => (checked ? [...list, c.id] : list.filter((x) => x !== c.id)))}
                        />
                        <FieldLabel htmlFor={`invite-course-${c.id}`} className="font-normal">
                          {c.title}
                        </FieldLabel>
                      </Field>
                    ))}
                  </div>
                </FieldSet>
              )}
            </FieldGroup>
            <DialogFooter>
              <Button type="submit" disabled={pending || !label.trim()}>
                {pending && <Spinner />}
                ساختن کد
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
