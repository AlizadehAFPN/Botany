"use client";

import type { DraftChapter } from "@core/draft";
import { ArchiveIcon, ArchiveRestoreIcon, Trash2Icon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { deleteChapter, setChapterArchived, updateChapter } from "@/lib/chapter-actions";

import { useEditor } from "../editor/editor-context";
import { useUnsavedChanges } from "../editor/unsaved";

/** The chapter's title and book section; archiving it, or deleting it while nothing in it was ever published. */
export function ChapterSettings({ chapter, wasPublished, contentPublished }: { chapter: DraftChapter; wasPublished: boolean; contentPublished: boolean }) {
  const { courseId } = useEditor();
  const initial = { title: chapter.title, section: chapter.section ?? "" };
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [pending, start] = useTransition();
  const [dialog, setDialog] = useState<"archive" | "delete" | null>(null);
  const dirty = values.title !== saved.title || values.section !== saved.section;
  useUnsavedChanges(dirty);
  const canDelete = !wasPublished && !contentPublished;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!values.title.trim() || !dirty) return;
    const sent = values;
    start(async () => {
      const result = await updateChapter(courseId, chapter.localId, sent);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSaved(sent);
      toast.success("ذخیره شد.");
    });
  }

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="rounded-xl bg-card p-5 ring-1 ring-foreground/10 md:p-6">
        <FieldGroup className="max-w-2xl">
          <div className="grid gap-5 @2xl/main:grid-cols-[1fr_12rem]">
            <Field>
              <FieldLabel htmlFor="chapter-title">عنوان</FieldLabel>
              <Input id="chapter-title" value={values.title} onChange={(e) => setValues((v) => ({ ...v, title: e.target.value }))} required maxLength={300} />
            </Field>
            <Field>
              <FieldLabel htmlFor="chapter-section">شمارهٔ بخش در کتاب</FieldLabel>
              <Input id="chapter-section" value={values.section} onChange={(e) => setValues((v) => ({ ...v, section: e.target.value }))} maxLength={100} placeholder="مثلاً ۲-۲-۱" />
            </Field>
          </div>
          <Field>
            <FieldLabel>شناسه</FieldLabel>
            <p dir="ltr" className="text-start font-mono text-sm">
              {chapter.localId}
            </p>
            <FieldDescription>عوض نمی‌شود: سرفصل‌های خوانده‌شدهٔ هر کس با همین شناسه نگه داشته می‌شود.</FieldDescription>
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={!dirty || pending || !values.title.trim()}>
              {pending && <Spinner />}
              ذخیره
            </Button>
            {dirty && (
              <Button type="button" variant="ghost" onClick={() => setValues(saved)} disabled={pending}>
                برگرداندن تغییرها
              </Button>
            )}
          </div>
        </FieldGroup>
      </form>

      <div className="divide-y rounded-xl bg-card ring-1 ring-foreground/10">
        <div className="flex flex-wrap items-center gap-4 p-5">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-medium">{chapter.archived ? "برگرداندن از بایگانی" : "بایگانی سرفصل"}</p>
            <p className="text-sm text-muted-foreground">
              {chapter.archived
                ? "سرفصل با کارت‌ها و سوال‌هایش در انتشار بعدی به گوشی‌ها برمی‌گردد."
                : "سرفصل و کارت‌ها و سوال‌هایش در انتشار بعدی از گوشی‌ها برداشته می‌شوند. پیشرفت افراد روی آن‌ها می‌ماند و اگر برگردانی‌اش، سر جایش است."}
            </p>
          </div>
          <Button variant="outline" onClick={() => setDialog("archive")}>
            {chapter.archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
            {chapter.archived ? "برگرداندن" : "بایگانی"}
          </Button>
        </div>
        {canDelete && (
          <div className="flex flex-wrap items-center gap-4 p-5">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-medium text-destructive">حذف سرفصل</p>
              <p className="text-sm text-muted-foreground">هیچ‌چیز این سرفصل هنوز منتشر نشده، پس می‌شود برای همیشه حذفش کرد.</p>
            </div>
            <Button variant="destructive" onClick={() => setDialog("delete")}>
              <Trash2Icon />
              حذف
            </Button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={dialog === "archive"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={chapter.archived ? `«${chapter.title}» برگردد؟` : `«${chapter.title}» بایگانی شود؟`}
        description={
          chapter.archived
            ? "سرفصل در انتشار بعدی دوباره روی گوشی‌ها می‌آید. اگر درس گروه‌بندی دارد، به آخرین گروه اضافه می‌شود."
            : "سرفصل در انتشار بعدی از گوشی‌ها برداشته می‌شود؛ پیشرفت افراد روی کارت‌هایش می‌ماند. هر وقت بخواهی برمی‌گردد."
        }
        confirm={chapter.archived ? "برگرداندن" : "بایگانی"}
        action={async () => {
          const result = await setChapterArchived(courseId, chapter.localId, !chapter.archived);
          if (result.ok && result.value.group) toast.info(`به گروه «${result.value.group}» اضافه شد.`);
          return result;
        }}
        success={chapter.archived ? "سرفصل برگشت." : "سرفصل بایگانی شد."}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={`«${chapter.title}» حذف شود؟`}
        description="سرفصل با متن، کارت‌ها، سوال‌ها و شماره‌گذاری عکس‌هایش برای همیشه پاک می‌شود و برنمی‌گردد."
        confirm="حذف برای همیشه"
        destructive
        action={() => deleteChapter(courseId, chapter.localId)}
      />
    </div>
  );
}
