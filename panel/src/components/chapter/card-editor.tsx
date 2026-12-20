"use client";

import type { DraftCard, DraftChapter } from "@core/draft";
import { ChevronDownIcon, PlusIcon, XIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { faNumber } from "@/lib/format";
import { saveCard } from "@/lib/item-actions";
import { cn } from "@/lib/utils";

import { useEditor } from "../editor/editor-context";
import { MarkdownEditor } from "../editor/markdown-editor";
import { useUnsavedChanges } from "../editor/unsaved";
import { ItemNumber, TagInput } from "./item-parts";

interface Values {
  front: string;
  back: string;
  distractors: string[];
  tags: string[];
  quiz: boolean;
}

const fromCard = (card: DraftCard | null): Values => ({
  front: card?.front ?? "",
  back: card?.back ?? "",
  distractors: card?.distractors ?? [],
  tags: card?.tags ?? [],
  quiz: card?.quiz ?? true,
});

const same = (a: Values, b: Values) => JSON.stringify(a) === JSON.stringify(b);

/**
 * One flashcard, new or existing. ⌘/Ctrl + Enter saves; for a new card it saves and opens the
 * next one, so a whole chapter can be typed without the mouse.
 */
export function CardEditor({
  chapter,
  card,
  number,
  onClose,
  onSavedNext,
}: {
  chapter: DraftChapter;
  card: DraftCard | null;
  number: number;
  onClose: () => void;
  /** New cards only: after saving, open a fresh editor for the next card. */
  onSavedNext?: () => void;
}) {
  const { courseId } = useEditor();
  const id = useId();
  const initial = fromCard(card);
  const [values, setValues] = useState(initial);
  const [tried, setTried] = useState(false);
  const [extra, setExtra] = useState(initial.distractors.length > 0 || !initial.quiz);
  /** Set once an option is added with the button, so the new field gets the cursor. */
  const [added, setAdded] = useState(false);
  const [pending, start] = useTransition();
  const dirty = !same(values, initial);
  useUnsavedChanges(dirty);
  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((v) => ({ ...v, [key]: value }));
  const missingFront = !values.front.trim();
  const missingBack = !values.back.trim();

  function save(next: boolean) {
    setTried(true);
    if (missingFront || missingBack || pending) return;
    start(async () => {
      const result = await saveCard(courseId, chapter.localId, card?.id ?? null, values);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (card) toast.success("کارت ذخیره شد.");
      if (next && onSavedNext) onSavedNext();
      else onClose();
    });
  }

  const submit = () => save(!card);

  return (
    <div
      className="space-y-4 rounded-xl bg-card p-4 ring-2 ring-primary/40"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !dirty) onClose();
      }}
    >
      <div className="flex items-center gap-2">
        <ItemNumber n={faNumber(number)} />
        <h3 className="text-sm font-medium">{card ? "ویرایش کارت" : "کارت تازه"}</h3>
      </div>

      <div className="grid gap-4 @3xl/main:grid-cols-2">
        <Field data-invalid={tried && missingFront}>
          <FieldLabel htmlFor={`${id}-front`}>رو (سوال)</FieldLabel>
          <MarkdownEditor
            id={`${id}-front`}
            label="روی کارت"
            value={values.front}
            onChange={(v) => set("front", v)}
            dir={chapter.assetDir}
            rows={3}
            autoFocus
            invalid={tried && missingFront}
            onSubmit={submit}
            placeholder="مثلاً: کار **هسته** چیست؟"
          />
        </Field>
        <Field data-invalid={tried && missingBack}>
          <FieldLabel htmlFor={`${id}-back`}>پشت (جواب)</FieldLabel>
          <MarkdownEditor
            id={`${id}-back`}
            label="پشت کارت"
            value={values.back}
            onChange={(v) => set("back", v)}
            dir={chapter.assetDir}
            rows={3}
            invalid={tried && missingBack}
            onSubmit={submit}
            placeholder="جواب کوتاه و دقیق"
          />
        </Field>
      </div>

      <Field>
        <FieldLabel htmlFor={`${id}-tags`}>برچسب‌ها</FieldLabel>
        <TagInput id={`${id}-tags`} value={values.tags} onChange={(tags) => set("tags", tags)} />
      </Field>

      <div className="rounded-lg border">
        <button
          type="button"
          onClick={() => setExtra((o) => !o)}
          aria-expanded={extra}
          className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm font-medium"
        >
          سوال چندگزینه‌ای خودکار
          <span className="text-xs font-normal text-muted-foreground">
            {values.quiz
              ? values.distractors.length
                ? `${faNumber(values.distractors.length)} گزینهٔ غلط`
                : "گزینه‌های غلط از کارت‌های دیگر"
              : "در آزمون تشریحی می‌آید"}
          </span>
          <ChevronDownIcon className={cn("ms-auto size-4 transition-transform", extra && "rotate-180")} />
        </button>
        {extra && (
          <div className="space-y-4 border-t px-3 py-3">
            <label className="flex items-start gap-3 text-sm">
              <Switch checked={values.quiz} onCheckedChange={(on) => set("quiz", on)} className="mt-0.5" />
              <span>
                از این کارت در آزمون‌ها سوال چندگزینه‌ای ساخته شود
                <span className="block text-xs text-muted-foreground">
                  خاموش باشد، کارت در آزمون تشریحی می‌آید: جواب را خودش به یاد می‌آورد و خودش نمره می‌دهد. برای جواب‌های طولانی یا فهرستی بهتر است. کارتی که
                  پشتش عکس دارد همیشه تشریحی است.
                </span>
              </span>
            </label>
            {values.quiz && (
              <Field>
                <FieldLabel>گزینه‌های غلط</FieldLabel>
                <FieldDescription>اختیاری. اگر کم باشد، اپ جواب کارت‌های دیگر (اول همین سرفصل) را گزینهٔ غلط می‌کند.</FieldDescription>
                <div className="space-y-2">
                  {values.distractors.map((d, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        dir="auto"
                        value={d}
                        onChange={(e) =>
                          set(
                            "distractors",
                            values.distractors.map((x, j) => (j === i ? e.target.value : x)),
                          )
                        }
                        aria-label={`گزینهٔ غلط ${faNumber(i + 1)}`}
                        autoFocus={added && i === values.distractors.length - 1}
                        className="h-9 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() =>
                          set(
                            "distractors",
                            values.distractors.filter((_, j) => j !== i),
                          )
                        }
                        aria-label={`برداشتن گزینهٔ غلط ${faNumber(i + 1)}`}
                      >
                        <XIcon />
                      </Button>
                    </div>
                  ))}
                  {values.distractors.length < 20 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setAdded(true);
                        set("distractors", [...values.distractors, ""]);
                      }}
                    >
                      <PlusIcon />
                      گزینهٔ غلط
                    </Button>
                  )}
                </div>
              </Field>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => save(false)} disabled={pending}>
          {pending && <Spinner />}
          ذخیره
        </Button>
        {!card && onSavedNext && (
          <Button variant="secondary" onClick={() => save(true)} disabled={pending}>
            ذخیره و کارت بعدی
          </Button>
        )}
        <Button variant="ghost" onClick={onClose} disabled={pending}>
          {dirty ? "انصراف" : "بستن"}
        </Button>
        <span className="ms-auto hidden text-xs text-muted-foreground sm:inline">
          <Kbd>⌘</Kbd> + <Kbd>Enter</Kbd> {card ? "ذخیره" : "ذخیره و بعدی"}
        </span>
      </div>
    </div>
  );
}
