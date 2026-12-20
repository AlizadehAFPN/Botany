"use client";

import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  EllipsisIcon,
  FolderInputIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { memo, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { RichText } from "@/components/rich-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteItem, moveItem, moveItemToChapter, setItemArchived } from "@/lib/item-actions";
import { cn } from "@/lib/utils";

import { useEditor, useItemStatus } from "../editor/editor-context";
import { previewMarkdown } from "../editor/markdown";
import type { ChapterRef } from "./chapter-tabs";

/** A short Markdown field drawn as the app would. */
export const Markdown = memo(function Markdown({ text, dir, className }: { text: string; dir: string; className?: string }) {
  const { images, imageSource } = useEditor();
  const blocks = useMemo(() => previewMarkdown(text, dir, images).blocks, [text, dir, images]);
  return <RichText value={blocks} imageSource={imageSource} className={className} />;
});

/** "تازه" (not on the phones yet) or "ویرایش‌شده" (changed since the last publication). */
export function StatusBadge({ id, updatedAt }: { id: string; updatedAt: number }) {
  const status = useItemStatus(id, updatedAt);
  if (status === "new") return <Badge className="bg-gold-soft text-gold">تازه</Badge>;
  if (status === "edited") return <Badge className="bg-warning-soft text-warning">ویرایش‌شده</Badge>;
  return null;
}

/** Labels for a card or question: type and Enter (or comma), click a suggestion, × to remove. */
export function TagInput({ value, onChange, id }: { value: string[]; onChange: (tags: string[]) => void; id?: string }) {
  const { tags: known } = useEditor();
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const tag = raw.trim().replace(/[،,]+$/, "").trim();
    if (tag && !value.includes(tag) && value.length < 50) onChange([...value, tag.slice(0, 100)]);
    setDraft("");
  };
  const suggestions = known.filter((t) => !value.includes(t) && (!draft || t.includes(draft.trim()))).slice(0, 8);
  return (
    <div className="space-y-1.5">
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border bg-background px-2 py-1.5 shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        {value.map((tag) => (
          <Badge key={tag} variant="secondary" className="gap-1 pe-1">
            {tag}
            <button type="button" onClick={() => onChange(value.filter((t) => t !== tag))} aria-label={`برداشتن «${tag}»`} className="rounded-full hover:bg-foreground/10">
              <XIcon className="size-3" />
            </button>
          </Badge>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => (/[،,]$/.test(e.target.value) ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => draft.trim() && add(draft)}
          placeholder={value.length ? "" : "مثلاً جزوه"}
          className="min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {suggestions.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => add(t)}
              className="rounded-full border border-dashed px-2 py-0.5 text-xs text-muted-foreground hover:border-solid hover:text-foreground"
            >
              + {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const WORDS = {
  card: { one: "کارت", the: "این کارت" },
  question: { one: "سوال", the: "این سوال" },
} as const;

/** Order, move to another chapter, archive, bring back, or (never published) delete. */
export function ItemMenu({
  kind,
  id,
  chapterId,
  archived,
  first,
  last,
  chapters,
}: {
  kind: "card" | "question";
  id: string;
  chapterId: string;
  archived: boolean;
  first: boolean;
  last: boolean;
  chapters: ChapterRef[];
}) {
  const { courseId, published } = useEditor();
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const word = WORDS[kind];
  const wasPublished = published.has(id);

  const run = (work: () => Promise<{ ok: boolean; error?: string }>, done?: string) =>
    start(async () => {
      const result = await work();
      if (!result.ok) toast.error(result.error);
      else if (done) toast.success(done);
    });

  function archive(next: boolean) {
    start(async () => {
      const result = await setItemArchived(kind, courseId, id, next);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (next)
        toast.success(`${word.one} بایگانی شد؛ در انتشار بعدی از گوشی‌ها برداشته می‌شود.`, {
          duration: 10_000,
          action: {
            label: "برگرداندن",
            onClick: () =>
              void setItemArchived(kind, courseId, id, false).then((r) => (r.ok ? toast.success(`${word.one} برگشت.`) : toast.error(r.error))),
          },
        });
      else toast.success(`${word.one} برگشت.`);
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`کارهای ${word.the}`} disabled={pending} />}>
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {!archived && (
            <>
              <DropdownMenuItem disabled={first} onClick={() => run(() => moveItem(kind, courseId, chapterId, id, -1))}>
                <ArrowUpIcon />
                یکی بالاتر
              </DropdownMenuItem>
              <DropdownMenuItem disabled={last} onClick={() => run(() => moveItem(kind, courseId, chapterId, id, 1))}>
                <ArrowDownIcon />
                یکی پایین‌تر
              </DropdownMenuItem>
              {chapters.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <FolderInputIcon />
                    انتقال به سرفصل دیگر
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="max-h-80 w-64 overflow-y-auto">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>پیشرفت افراد روی {word.the} می‌ماند.</DropdownMenuLabel>
                      {chapters.map((c) => (
                        <DropdownMenuItem key={c.localId} onClick={() => run(() => moveItemToChapter(kind, courseId, id, c.localId), `${word.one} به «${c.title}» رفت.`)}>
                          <span className="truncate">{c.title}</span>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onClick={() => archive(!archived)}>
            {archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
            {archived ? "برگرداندن از بایگانی" : "بایگانی"}
          </DropdownMenuItem>
          {!wasPublished && (
            <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
              <Trash2Icon />
              حذف
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`${word.the} حذف شود؟`}
        description={`${word.the} هنوز منتشر نشده و روی گوشی کسی نیست، پس می‌شود برای همیشه حذفش کرد. برنمی‌گردد.`}
        confirm="حذف"
        destructive
        action={() => deleteItem(kind, courseId, id)}
        success={`${word.one} حذف شد.`}
      />
    </>
  );
}

/** "۳" in a small circle: an item's place in its chapter. */
export function ItemNumber({ n, className }: { n: string; className?: string }) {
  return (
    <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground tabular-nums", className)}>
      {n}
    </span>
  );
}
