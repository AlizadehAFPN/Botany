"use client";

import type { DraftChapter, DraftQuestion, QuestionType } from "@core/draft";
import { MAX_KEY_POINTS } from "@core/schema";
import { CheckIcon, PlusIcon, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { faNumber } from "@/lib/format";
import { saveQuestion, type QuestionInput } from "@/lib/item-actions";
import { cn } from "@/lib/utils";

import { useEditor } from "../editor/editor-context";
import { MarkdownEditor } from "../editor/markdown-editor";
import { useUnsavedChanges } from "../editor/unsaved";
import { ItemNumber, TagInput } from "./item-parts";

export const QUESTION_TYPES: { value: QuestionType; label: string; hint: string }[] = [
  { value: "choice", label: "چندگزینه‌ای", hint: "یک یا چند گزینهٔ درست" },
  { value: "truefalse", label: "درست یا نادرست", hint: "یک جمله که درست است یا غلط" },
  { value: "open", label: "تشریحی", hint: "جواب را می‌نویسد، بعد با کلید نمره (یا جواب کامل) خودش نمره می‌دهد" },
];

interface Values {
  type: QuestionType;
  prompt: string;
  explanation: string;
  tags: string[];
  options: string[];
  /** 0-based. */
  correct: number[];
  shuffle: boolean;
  truth: boolean | null;
  answer: string;
  /** Open questions: the mark key's points. */
  key: string[];
}

function fromQuestion(q: DraftQuestion | null, type: QuestionType): Values {
  const answer = q?.answer;
  return {
    type: q?.type ?? type,
    prompt: q?.prompt ?? "",
    explanation: q?.explanation ?? "",
    tags: q?.tags ?? [],
    // An open question's `options` are its mark key, not choices.
    options: q?.type !== "open" && q?.options?.length ? q.options : ["", "", "", ""],
    correct: q?.type === "choice" ? (Array.isArray(answer) ? answer : typeof answer === "number" ? [answer] : []).map((n) => n - 1) : [],
    shuffle: q?.shuffle ?? true,
    truth: typeof answer === "boolean" ? answer : null,
    answer: typeof answer === "string" ? answer : "",
    key: q?.type === "open" && q.options?.length ? q.options : [],
  };
}

/** What would be sent, or why not. Empty options are dropped (and their ticks with them). */
function toInput(v: Values): { input: QuestionInput } | { problem: string } {
  const base = { prompt: v.prompt, explanation: v.explanation, tags: v.tags };
  if (!v.prompt.trim()) return { problem: "متن سوال را بنویس." };
  switch (v.type) {
    case "choice": {
      const kept = v.options.map((text, i) => ({ text: text.trim(), i })).filter((o) => o.text);
      if (kept.length < 2) return { problem: "دست‌کم دو گزینه بنویس." };
      const correct = kept.flatMap((o, j) => (v.correct.includes(o.i) ? [j] : []));
      if (!correct.length) return { problem: "گزینهٔ درست را علامت بزن." };
      return { input: { ...base, type: "choice", options: kept.map((o) => o.text), correct, shuffle: v.shuffle } };
    }
    case "truefalse":
      if (v.truth === null) return { problem: "بگو جمله درست است یا نادرست." };
      return { input: { ...base, type: "truefalse", answer: v.truth } };
    case "open": {
      if (!v.answer.trim()) return { problem: "جواب درست را بنویس." };
      const key = v.key.map((p) => p.trim()).filter(Boolean);
      if (key.length === 1) return { problem: "کلید نمره دست‌کم دو نکته می‌خواهد (یا آن یک نکته را بردار)." };
      return { input: { ...base, type: "open", answer: v.answer, key } };
    }
  }
}

/** One question, new or existing, of any of the three kinds. ⌘/Ctrl + Enter saves. */
export function QuestionEditor({
  chapter,
  question,
  number,
  onClose,
  onSavedNext,
  type = "choice",
}: {
  chapter: DraftChapter;
  question: DraftQuestion | null;
  number: number;
  onClose: () => void;
  /** New questions only: after saving, open a fresh editor for the next one, of the same type. */
  onSavedNext?: (type: QuestionType) => void;
  /** New questions only: the type to start with. */
  type?: QuestionType;
}) {
  const { courseId } = useEditor();
  const id = useId();
  const initial = fromQuestion(question, type);
  const [values, setValues] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  // A warning may sit below the screen when ⌘↵ is pressed in the question text.
  useEffect(() => {
    if (problem) alert.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [problem]);
  /** Set once an option is added with the button, so the new field gets the cursor. */
  const [added, setAdded] = useState(false);
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useUnsavedChanges(dirty);
  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setProblem(null);
  };

  function save(next: boolean) {
    if (pending) return;
    const checked = toInput(values);
    if ("problem" in checked) {
      setProblem(checked.problem);
      return;
    }
    start(async () => {
      const result = await saveQuestion(courseId, chapter.localId, question?.id ?? null, checked.input);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (question) toast.success("سوال ذخیره شد.");
      if (next && onSavedNext) onSavedNext(values.type);
      else onClose();
    });
  }
  const submit = () => save(!question);

  const toggleCorrect = (i: number) =>
    set("correct", values.correct.includes(i) ? values.correct.filter((c) => c !== i) : [...values.correct, i].sort((a, b) => a - b));
  const removeOption = (i: number) =>
    setValues((v) => ({
      ...v,
      options: v.options.filter((_, j) => j !== i),
      correct: v.correct.filter((c) => c !== i).map((c) => (c > i ? c - 1 : c)),
    }));

  return (
    <div
      className="space-y-4 rounded-xl bg-card p-4 ring-2 ring-primary/40"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !dirty) onClose();
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <ItemNumber n={faNumber(number)} />
        <h3 className="text-sm font-medium">{question ? "ویرایش سوال" : "سوال تازه"}</h3>
        <div className="ms-auto inline-flex rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="نوع سوال">
          {QUESTION_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={values.type === t.value}
              title={t.hint}
              onClick={() => set("type", t.value)}
              className={cn(
                "rounded-md px-3 py-1 text-sm transition-colors focus-visible:outline-2",
                values.type === t.value ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <Field>
        <FieldLabel htmlFor={`${id}-prompt`}>{values.type === "truefalse" ? "جمله" : "متن سوال"}</FieldLabel>
        <MarkdownEditor
          id={`${id}-prompt`}
          label="متن سوال"
          value={values.prompt}
          onChange={(v) => set("prompt", v)}
          dir={chapter.assetDir}
          rows={3}
          autoFocus
          onSubmit={submit}
          placeholder={values.type === "truefalse" ? "مثلاً: دیوارهٔ سلولی فقط در سلول‌های گیاهی هست." : "سوال را بنویس"}
        />
      </Field>

      {values.type === "choice" && (
        <Field>
          <FieldLabel>گزینه‌ها</FieldLabel>
          <FieldDescription>کنار گزینهٔ درست تیک بزن؛ اگر بیش از یکی درست است، همه را.</FieldDescription>
          <ol className="space-y-2">
            {values.options.map((option, i) => {
              const right = values.correct.includes(i);
              return (
                <li key={i} className="flex items-center gap-2">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={right}
                    aria-label={`گزینهٔ ${faNumber(i + 1)} درست است`}
                    onClick={() => toggleCorrect(i)}
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-medium transition-colors focus-visible:outline-2",
                      right ? "border-success bg-success text-white" : "text-muted-foreground hover:border-success",
                    )}
                  >
                    {right ? <CheckIcon className="size-4" /> : faNumber(i + 1)}
                  </button>
                  <input
                    dir="auto"
                    value={option}
                    onChange={(e) =>
                      set(
                        "options",
                        values.options.map((x, j) => (j === i ? e.target.value : x)),
                      )
                    }
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        e.preventDefault();
                        submit();
                      }
                    }}
                    placeholder={`گزینهٔ ${faNumber(i + 1)}`}
                    autoFocus={added && i === values.options.length - 1}
                    aria-label={`گزینهٔ ${faNumber(i + 1)}`}
                    className={cn(
                      "h-9 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                      right && "border-success/60",
                    )}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => removeOption(i)}
                    disabled={values.options.length <= 2}
                    aria-label={`برداشتن گزینهٔ ${faNumber(i + 1)}`}
                  >
                    <XIcon />
                  </Button>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap items-center gap-4">
            {values.options.length < 20 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setAdded(true);
                  set("options", [...values.options, ""]);
                }}
              >
                <PlusIcon />
                گزینه
              </Button>
            )}
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={values.shuffle} onCheckedChange={(on) => set("shuffle", on)} />
              ترتیب گزینه‌ها در اپ به‌هم بخورد
            </label>
          </div>
        </Field>
      )}

      {values.type === "truefalse" && (
        <Field>
          <FieldLabel>این جمله</FieldLabel>
          <div className="flex gap-2" role="radiogroup" aria-label="جواب">
            {[
              { value: true, label: "درست است" },
              { value: false, label: "نادرست است" },
            ].map((o) => (
              <button
                key={String(o.value)}
                type="button"
                role="radio"
                aria-checked={values.truth === o.value}
                onClick={() => set("truth", o.value)}
                className={cn(
                  "flex-1 rounded-lg border-2 px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 sm:flex-none",
                  values.truth === o.value
                    ? o.value
                      ? "border-success bg-success-soft text-success"
                      : "border-destructive bg-danger-soft text-destructive"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </Field>
      )}

      {values.type === "open" && (
        <Field>
          <FieldLabel htmlFor={`${id}-answer`}>جواب درست</FieldLabel>
          <MarkdownEditor
            id={`${id}-answer`}
            label="جواب درست"
            value={values.answer}
            onChange={(v) => set("answer", v)}
            dir={chapter.assetDir}
            rows={3}
            onSubmit={submit}
            placeholder="همان جوابی که بعد از جواب دادن نشان داده می‌شود"
          />
        </Field>
      )}

      {values.type === "open" && (
        <Field>
          <FieldLabel>کلید نمره (اختیاری)</FieldLabel>
          <FieldDescription>
            نکته‌هایی که یک جواب کامل باید بگوید، هر کدام جدا. در اپ، بعد از نوشتن جواب، هر نکته‌ای را که گفته بود تیک می‌زند و نمره از روی آن‌ها حساب می‌شود.
          </FieldDescription>
          {values.key.length > 0 && (
            <ol className="space-y-2">
              {values.key.map((point, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md border-2 text-xs font-medium text-muted-foreground">
                    {faNumber(i + 1)}
                  </span>
                  <textarea
                    dir="auto"
                    rows={1}
                    value={point}
                    onChange={(e) =>
                      set(
                        "key",
                        values.key.map((x, j) => (j === i ? e.target.value : x)),
                      )
                    }
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        e.preventDefault();
                        submit();
                      }
                    }}
                    placeholder={`نکتهٔ ${faNumber(i + 1)}`}
                    autoFocus={added && i === values.key.length - 1}
                    aria-label={`نکتهٔ ${faNumber(i + 1)} از کلید نمره`}
                    className="field-sizing-content min-h-9 min-w-0 flex-1 resize-none rounded-lg border bg-background px-3 py-1.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() =>
                      set(
                        "key",
                        values.key.filter((_, j) => j !== i),
                      )
                    }
                    aria-label={`برداشتن نکتهٔ ${faNumber(i + 1)}`}
                  >
                    <XIcon />
                  </Button>
                </li>
              ))}
            </ol>
          )}
          {values.key.length < MAX_KEY_POINTS && (
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setAdded(true);
                  // An empty key starts with two points: a key needs at least two.
                  set("key", values.key.length === 0 ? ["", ""] : [...values.key, ""]);
                }}
              >
                <PlusIcon />
                {values.key.length === 0 ? "کلید نمره" : "نکته"}
              </Button>
            </div>
          )}
        </Field>
      )}

      <div className="grid gap-4 @3xl/main:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${id}-explanation`}>توضیح (اختیاری)</FieldLabel>
          <MarkdownEditor
            id={`${id}-explanation`}
            label="توضیح"
            value={values.explanation}
            onChange={(v) => set("explanation", v)}
            dir={chapter.assetDir}
            rows={2}
            onSubmit={submit}
            placeholder="چرا این جواب درست است؛ بعد از جواب دادن نشان داده می‌شود."
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-tags`}>برچسب‌ها</FieldLabel>
          <TagInput id={`${id}-tags`} value={values.tags} onChange={(tags) => set("tags", tags)} />
        </Field>
      </div>

      {problem && (
        <p ref={alert} role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-destructive">
          {problem}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => save(false)} disabled={pending}>
          {pending && <Spinner />}
          ذخیره
        </Button>
        {!question && onSavedNext && (
          <Button variant="secondary" onClick={() => save(true)} disabled={pending}>
            ذخیره و سوال بعدی
          </Button>
        )}
        <Button variant="ghost" onClick={onClose} disabled={pending}>
          {dirty ? "انصراف" : "بستن"}
        </Button>
        <span className="ms-auto hidden text-xs text-muted-foreground sm:inline">
          <Kbd>⌘</Kbd> + <Kbd>Enter</Kbd> {question ? "ذخیره" : "ذخیره و بعدی"}
        </span>
      </div>
    </div>
  );
}
