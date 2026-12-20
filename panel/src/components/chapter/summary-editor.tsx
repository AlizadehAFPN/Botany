"use client";

import type { DraftChapter } from "@core/draft";
import { CheckIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { updateChapter } from "@/lib/chapter-actions";

import { useEditor } from "../editor/editor-context";
import { MarkdownEditor } from "../editor/markdown-editor";
import { useUnsavedChanges } from "../editor/unsaved";

/** The chapter's text: what the app shows on the chapter page, above its cards. */
export function SummaryEditor({ chapter }: { chapter: DraftChapter }) {
  const { courseId } = useEditor();
  const [value, setValue] = useState(chapter.summary);
  const [saved, setSaved] = useState(chapter.summary);
  const [pending, start] = useTransition();
  const dirty = value !== saved;
  useUnsavedChanges(dirty);

  function save() {
    if (!dirty || pending) return;
    const sent = value;
    start(async () => {
      const result = await updateChapter(courseId, chapter.localId, { summary: sent });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSaved(sent);
      toast.success("متن ذخیره شد.");
    });
  }

  return (
    <div className="space-y-3">
      <MarkdownEditor
        value={value}
        onChange={setValue}
        dir={chapter.assetDir}
        label="متن سرفصل"
        layout="split"
        rows={18}
        placeholder={"خلاصهٔ این سرفصل را بنویس.\n\nبرای کادر تعریف: > [!تعریف] عنوان\nبرای تیتر: ## تیتر"}
        onSave={save}
      />
      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-xl bg-card/95 px-3 py-2 shadow-sm ring-1 ring-foreground/10 backdrop-blur supports-backdrop-filter:bg-card/80">
        <Button onClick={save} disabled={!dirty || pending}>
          {pending && <Spinner />}
          ذخیره
        </Button>
        {dirty && (
          <Button variant="ghost" onClick={() => setValue(saved)} disabled={pending}>
            برگرداندن تغییرها
          </Button>
        )}
        <span className="ms-auto flex items-center gap-1.5 text-xs text-muted-foreground">
          {dirty ? (
            <>
              ذخیره نشده · <Kbd>⌘S</Kbd>
            </>
          ) : (
            <>
              <CheckIcon className="size-3.5 text-success" />
              ذخیره شده؛ با انتشار بعدی به گوشی‌ها می‌رسد.
            </>
          )}
        </span>
      </div>
    </div>
  );
}
