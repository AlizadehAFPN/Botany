"use client";

import { AlertTriangleIcon, CircleCheckIcon, OctagonXIcon, SendIcon, Trash2Icon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { previewPublish, publishCourse, type PublishPreview } from "@/lib/actions";
import { faNumber } from "@/lib/format";

const KIND_LABEL = { course: "درس", chapter: "سرفصل", card: "کارت", question: "سوال" } as const;

/**
 * Publishing in two steps: first the draft is compiled exactly as it would be published and
 * every problem is shown; only then can it go out as the next version.
 */
export function PublishDialog({ courseId, disabled, hasChanges }: { courseId: string; disabled: boolean; hasChanges: boolean }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<PublishPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [checking, startCheck] = useTransition();
  const [publishing, startPublish] = useTransition();

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) return;
    setPreview(null);
    setError(null);
    setNote("");
    startCheck(async () => {
      const result = await previewPublish(courseId);
      if (result.ok) setPreview(result.value);
      else setError(result.error);
    });
  }

  function publish() {
    if (!preview) return;
    startPublish(async () => {
      const result = await publishCourse(courseId, preview.version, note);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`نسخهٔ ${faNumber(result.value.version)} منتشر شد. با همگام‌سازی بعدی به گوشی‌ها می‌رسد.`);
      setOpen(false);
    });
  }

  const blocked = !preview || preview.errors.length > 0 || preview.unchanged;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button disabled={disabled} variant={hasChanges ? "default" : "outline"} />}>
        <SendIcon className="rtl:-scale-x-100" />
        انتشار
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{preview && !blocked ? `انتشار نسخهٔ ${faNumber(preview.version)}` : "انتشار"}</DialogTitle>
          <DialogDescription>نسخهٔ تازه با همگام‌سازی بعدی هر نفر به گوشی‌اش می‌رسد. نسخه‌های قبلی می‌مانند و برگشت‌پذیرند.</DialogDescription>
        </DialogHeader>

        <div className="max-h-[55vh] space-y-4 overflow-y-auto">
          {checking && (
            <div className="space-y-2" aria-label="در حال بررسی">
              <Skeleton className="h-12 rounded-lg" />
              <Skeleton className="h-20 rounded-lg" />
            </div>
          )}
          {error && <p className="rounded-lg bg-danger-soft p-3 text-sm text-destructive">{error}</p>}
          {preview && (
            <>
              {preview.errors.length > 0 ? (
                <ProblemList
                  tone="error"
                  title={`${faNumber(preview.errors.length)} مشکل که قبل از انتشار باید درست شود`}
                  items={preview.errors.map((p) => `${p.file}: ${p.message}`)}
                />
              ) : preview.unchanged ? (
                <p className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm">
                  <CircleCheckIcon className="size-4 text-success" />
                  محتوا با آخرین نسخه یکی است؛ چیزی برای انتشار نیست.
                </p>
              ) : (
                preview.counts && (
                  <p className="flex items-center gap-2 rounded-lg bg-success-soft p-3 text-sm text-success">
                    <CircleCheckIcon className="size-4 shrink-0" />
                    آماده: {faNumber(preview.counts.chapters)} سرفصل، {faNumber(preview.counts.cards)} کارت، {faNumber(preview.counts.questions)} سوال و{" "}
                    {faNumber(preview.counts.images)} عکس.
                  </p>
                )
              )}
              {preview.removed.length > 0 && !preview.unchanged && (
                <ProblemList
                  tone="removed"
                  title={`${faNumber(preview.removed.length)} مورد از گوشی‌ها برداشته می‌شود (پیشرفت افراد روی آن‌ها می‌ماند)`}
                  items={preview.removed.map((r) => `${KIND_LABEL[r.kind]}: ${r.label}`)}
                />
              )}
              {preview.warnings.length > 0 && (
                <ProblemList
                  tone="warning"
                  title={`${faNumber(preview.warnings.length)} هشدار (مانع انتشار نیست)`}
                  items={preview.warnings.map((p) => `${p.file}: ${p.message}`)}
                />
              )}
              {!blocked && (
                <Field>
                  <FieldLabel htmlFor="publish-note">یادداشت این نسخه (اختیاری)</FieldLabel>
                  <Textarea
                    id="publish-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="مثلاً: ده کارت تازه برای فصل ۳"
                    maxLength={1000}
                    rows={2}
                  />
                </Field>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <Button onClick={publish} disabled={blocked || publishing || checking}>
            {publishing && <Spinner />}
            {preview && !blocked ? `انتشار نسخهٔ ${faNumber(preview.version)}` : "انتشار"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProblemList({ tone, title, items }: { tone: "error" | "warning" | "removed"; title: string; items: string[] }) {
  const style = {
    error: { box: "bg-danger-soft text-destructive", icon: OctagonXIcon },
    warning: { box: "bg-warning-soft text-warning", icon: AlertTriangleIcon },
    removed: { box: "bg-info-soft text-info", icon: Trash2Icon },
  }[tone];
  const Icon = style.icon;
  return (
    <div className={`rounded-lg p-3 text-sm ${style.box}`}>
      <p className="flex items-center gap-2 font-medium">
        <Icon className="size-4 shrink-0" />
        {title}
      </p>
      <ul className="mt-2 max-h-40 list-disc space-y-1 overflow-y-auto ps-6 text-xs text-foreground/80">
        {items.slice(0, 100).map((item, i) => (
          <li key={i}>{item}</li>
        ))}
        {items.length > 100 && <li>و {faNumber(items.length - 100)} مورد دیگر</li>}
      </ul>
    </div>
  );
}
