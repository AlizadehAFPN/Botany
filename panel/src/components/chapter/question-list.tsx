"use client";

import type { DraftChapter, DraftQuestion, QuestionType } from "@core/draft";
import { ArchiveIcon, CheckIcon, ChevronDownIcon, CircleHelpIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { faNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

import type { ChapterRef } from "./chapter-tabs";
import { ItemMenu, ItemNumber, Markdown, StatusBadge } from "./item-parts";
import { QUESTION_TYPES, QuestionEditor } from "./question-editor";

/** The chapter's own questions, in order; they join the cards' questions in the app's exams. */
export function QuestionList({ chapter, questions, chapters }: { chapter: DraftChapter; questions: DraftQuestion[]; chapters: ChapterRef[] }) {
  const [editing, setEditing] = useState<Set<string>>(() => new Set());
  const [adding, setAdding] = useState(0);
  /** The type of the question saved last, for the next new one. */
  const [nextType, setNextType] = useState<QuestionType>("choice");
  const [showArchived, setShowArchived] = useState(false);
  const active = questions.filter((q) => !q.archived);
  const archived = questions.filter((q) => q.archived);
  const dir = chapter.assetDir;
  const open = (id: string, on: boolean) =>
    setEditing((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className="space-y-4">
      {(active.length > 0 || adding > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-muted-foreground">
            {faNumber(active.length)} سوال. در آزمون‌های اپ، این سوال‌ها کنار سوال‌هایی می‌آیند که از کارت‌ها ساخته می‌شوند.
          </p>
          <Button className="ms-auto" onClick={() => setAdding((n) => n + 1)} disabled={adding > 0}>
            <PlusIcon />
            سوال تازه
          </Button>
        </div>
      )}

      {active.length === 0 && adding === 0 ? (
        <Empty className="rounded-xl border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CircleHelpIcon />
            </EmptyMedia>
            <EmptyTitle>این سرفصل سوال جداگانه ندارد</EmptyTitle>
            <EmptyDescription>
              آزمون‌ها از کارت‌ها هم سوال می‌سازند. سوال جداگانه برای چیزهایی است که در کارت جا نمی‌شوند: چندگزینه‌ای، درست یا نادرست، یا تشریحی.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => setAdding(1)}>
              <PlusIcon />
              نوشتن اولین سوال
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ol className="space-y-2">
          {active.map((q, index) => (
            <li key={q.id} id={q.id} className="scroll-mt-24">
              {editing.has(q.id) ? (
                <QuestionEditor chapter={chapter} question={q} number={index + 1} onClose={() => open(q.id, false)} />
              ) : (
                <QuestionRow
                  question={q}
                  number={index + 1}
                  dir={dir}
                  onEdit={() => open(q.id, true)}
                  menu={
                    <ItemMenu
                      kind="question"
                      id={q.id}
                      chapterId={chapter.localId}
                      archived={false}
                      first={index === 0}
                      last={index === active.length - 1}
                      chapters={chapters}
                    />
                  }
                />
              )}
            </li>
          ))}
          {adding > 0 && (
            <li>
              <QuestionEditor
                key={adding}
                chapter={chapter}
                question={null}
                number={active.length + 1}
                onClose={() => setAdding(0)}
                type={nextType}
                onSavedNext={(type) => {
                  setNextType(type);
                  setAdding((n) => n + 1);
                }}
              />
            </li>
          )}
        </ol>
      )}

      {archived.length > 0 && (
        <div className="space-y-2 pt-2">
          <Button variant="ghost" size="sm" onClick={() => setShowArchived((s) => !s)} aria-expanded={showArchived} className="text-muted-foreground">
            <ArchiveIcon />
            بایگانی‌شده ({faNumber(archived.length)})
            <ChevronDownIcon className={cn("transition-transform", showArchived && "rotate-180")} />
          </Button>
          {showArchived && (
            <ol className="space-y-2">
              {archived.map((q) => (
                <li key={q.id}>
                  <QuestionRow
                    question={q}
                    dir={dir}
                    muted
                    menu={<ItemMenu kind="question" id={q.id} chapterId={chapter.localId} archived first last chapters={chapters} />}
                  />
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

function QuestionRow({
  question: q,
  number,
  dir,
  onEdit,
  menu,
  muted,
}: {
  question: DraftQuestion;
  number?: number;
  dir: string;
  onEdit?: () => void;
  menu: React.ReactNode;
  muted?: boolean;
}) {
  const correct = new Set(q.type === "choice" ? (Array.isArray(q.answer) ? q.answer : [q.answer]).map(Number) : []);
  return (
    <div className={cn("flex items-start gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10", muted && "opacity-60")}>
      <ItemNumber n={number ? faNumber(number) : "–"} className="mt-0.5" />
      {/* Clicking the text opens it too; the pencil button is the keyboard's way in. */}
      <div
        onClick={(e) => {
          if (onEdit && !(e.target as Element).closest("a")) onEdit();
        }}
        className={cn("min-w-0 flex-1 space-y-2", onEdit && "cursor-pointer")}
      >
        <Markdown text={q.prompt} dir={dir} className="text-sm leading-6" />
        {q.type === "choice" && (
          <ol className="grid gap-1 @2xl/main:grid-cols-2">
            {(q.options ?? []).map((option, i) => (
              <li
                key={i}
                className={cn(
                  "flex items-start gap-2 rounded-lg px-2 py-1 text-sm",
                  correct.has(i + 1) ? "bg-success-soft text-success" : "text-muted-foreground",
                )}
              >
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px]">
                  {correct.has(i + 1) ? <CheckIcon className="size-3" /> : faNumber(i + 1)}
                </span>
                <Markdown text={option} dir={dir} className="min-w-0 leading-6" />
              </li>
            ))}
          </ol>
        )}
        {q.type === "truefalse" && (
          <p className={cn("text-sm font-medium", q.answer ? "text-success" : "text-destructive")}>{q.answer ? "درست است" : "نادرست است"}</p>
        )}
        {q.type === "open" && typeof q.answer === "string" && (
          <div className="rounded-lg bg-muted/60 px-3 py-2">
            <p className="mb-0.5 text-[11px] font-medium text-muted-foreground">جواب</p>
            <Markdown text={q.answer} dir={dir} className="text-sm leading-6" />
          </div>
        )}
        {q.type === "open" && (q.options?.length ?? 0) > 0 && (
          <div className="rounded-lg bg-accent/60 px-3 py-2">
            <p className="mb-0.5 text-[11px] font-medium text-muted-foreground">کلید نمره · {faNumber(q.options?.length ?? 0)} نکته</p>
            <ol className="space-y-0.5">
              {(q.options ?? []).map((point, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <span className="mt-1 flex size-4 shrink-0 items-center justify-center rounded border text-[10px] text-muted-foreground">
                    {faNumber(i + 1)}
                  </span>
                  <Markdown text={point} dir={dir} className="min-w-0 leading-6" />
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <div className="flex items-center gap-0.5">
          {onEdit && (
            <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label={`ویرایش سوال ${number ? faNumber(number) : ""}`}>
              <PencilIcon />
            </Button>
          )}
          {menu}
        </div>
        <div className="flex max-w-40 flex-wrap justify-end gap-1">
          <Badge variant="outline">{QUESTION_TYPES.find((t) => t.value === q.type)?.label}</Badge>
          <StatusBadge id={q.id} updatedAt={q.updatedAt} />
          {q.tags.map((t) => (
            <Badge key={t} variant="secondary">
              {t}
            </Badge>
          ))}
        </div>
      </div>
    </div>
  );
}
