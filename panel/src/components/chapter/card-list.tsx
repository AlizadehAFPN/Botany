"use client";

import type { DraftCard, DraftChapter } from "@core/draft";
import { plainText } from "@core/richtext";
import { ArchiveIcon, ChevronDownIcon, PencilIcon, PlusIcon, SearchIcon, ShuffleIcon, SquareStackIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { faNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

import { useEditor } from "../editor/editor-context";
import { previewMarkdown } from "../editor/markdown";
import { CardEditor } from "./card-editor";
import type { ChapterRef } from "./chapter-tabs";
import { ItemMenu, ItemNumber, Markdown, StatusBadge } from "./item-parts";

/**
 * The chapter's flashcards in order. Each one opens in place for editing (several may be open
 * at once); new ones are written at the end, one after another.
 */
export function CardList({ chapter, cards, chapters }: { chapter: DraftChapter; cards: DraftCard[]; chapters: ChapterRef[] }) {
  const { images } = useEditor();
  const [editing, setEditing] = useState<Set<string>>(() => new Set());
  const [adding, setAdding] = useState(0);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const active = cards.filter((c) => !c.archived);
  const archived = cards.filter((c) => c.archived);
  const dir = chapter.assetDir;

  /** Plain text of each card, for the search box. */
  const searchable = useMemo(
    () =>
      new Map(
        cards.map((c) => [
          c.id,
          [plainText(previewMarkdown(c.front, dir, images).blocks), plainText(previewMarkdown(c.back, dir, images).blocks), ...c.tags].join(" ").toLowerCase(),
        ]),
      ),
    [cards, dir, images],
  );
  const q = query.trim().toLowerCase();
  const shown = q ? active.filter((c) => searchable.get(c.id)?.includes(q)) : active;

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
          <InputGroup className="max-w-xs flex-1">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جست‌وجو در کارت‌ها" aria-label="جست‌وجو در کارت‌ها" />
          </InputGroup>
          <span className="text-sm text-muted-foreground">
            {q ? `${faNumber(shown.length)} از ${faNumber(active.length)} کارت` : `${faNumber(active.length)} کارت`}
          </span>
          <Button className="ms-auto" onClick={() => setAdding((n) => n + 1)} disabled={adding > 0}>
            <PlusIcon />
            کارت تازه
          </Button>
        </div>
      )}

      {active.length === 0 && adding === 0 ? (
        <Empty className="rounded-xl border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SquareStackIcon />
            </EmptyMedia>
            <EmptyTitle>این سرفصل هنوز کارتی ندارد</EmptyTitle>
            <EmptyDescription>هر کارت یک سوال کوتاه روی و جوابش پشت است. اپ آن‌ها را با مرور فاصله‌دار یادت می‌دهد.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => setAdding(1)}>
              <PlusIcon />
              نوشتن اولین کارت
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ol className="space-y-2">
          {shown.map((card) => {
            const index = active.indexOf(card);
            return (
              <li key={card.id} id={card.id} className="scroll-mt-24">
                {editing.has(card.id) ? (
                  <CardEditor chapter={chapter} card={card} number={index + 1} onClose={() => open(card.id, false)} />
                ) : (
                  <CardRow
                    card={card}
                    number={index + 1}
                    dir={dir}
                    onEdit={() => open(card.id, true)}
                    menu={
                      <ItemMenu
                        kind="card"
                        id={card.id}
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
            );
          })}
          {adding > 0 && (
            <li>
              <CardEditor
                key={adding}
                chapter={chapter}
                card={null}
                number={active.length + 1}
                onClose={() => setAdding(0)}
                onSavedNext={() => setAdding((n) => n + 1)}
              />
            </li>
          )}
        </ol>
      )}

      {q && shown.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">کارتی با «{query.trim()}» پیدا نشد.</p>}

      {archived.length > 0 && (
        <div className="space-y-2 pt-2">
          <Button variant="ghost" size="sm" onClick={() => setShowArchived((s) => !s)} aria-expanded={showArchived} className="text-muted-foreground">
            <ArchiveIcon />
            بایگانی‌شده ({faNumber(archived.length)})
            <ChevronDownIcon className={cn("transition-transform", showArchived && "rotate-180")} />
          </Button>
          {showArchived && (
            <ol className="space-y-2">
              {archived.map((card) => (
                <li key={card.id}>
                  <CardRow
                    card={card}
                    dir={dir}
                    muted
                    menu={<ItemMenu kind="card" id={card.id} chapterId={chapter.localId} archived first last chapters={chapters} />}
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

function CardRow({
  card,
  number,
  dir,
  onEdit,
  menu,
  muted,
}: {
  card: DraftCard;
  number?: number;
  dir: string;
  onEdit?: () => void;
  menu: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <div className={cn("flex items-start gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10", muted && "opacity-60")}>
      <ItemNumber n={number ? faNumber(number) : "–"} className="mt-0.5" />
      {/* Clicking the text opens it too; the pencil button is the keyboard's way in. */}
      <div
        onClick={(e) => {
          if (onEdit && !(e.target as Element).closest("a")) onEdit();
        }}
        className={cn("grid min-w-0 flex-1 gap-x-6 gap-y-2 @2xl/main:grid-cols-2", onEdit && "cursor-pointer")}
      >
        <div className="min-w-0">
          <p className="mb-0.5 text-[11px] font-medium text-muted-foreground">رو</p>
          <Markdown text={card.front} dir={dir} className="text-sm leading-6" />
        </div>
        <div className="min-w-0 border-t pt-2 @2xl/main:border-s @2xl/main:border-t-0 @2xl/main:ps-6 @2xl/main:pt-0">
          <p className="mb-0.5 text-[11px] font-medium text-muted-foreground">پشت</p>
          <Markdown text={card.back} dir={dir} className="text-sm leading-6 text-muted-foreground" />
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <div className="flex items-center gap-0.5">
          {onEdit && (
            <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label={`ویرایش کارت ${number ? faNumber(number) : ""}`}>
              <PencilIcon />
            </Button>
          )}
          {menu}
        </div>
        <div className="flex max-w-40 flex-wrap justify-end gap-1">
          <StatusBadge id={card.id} updatedAt={card.updatedAt} />
          {!card.quiz && (
            <Badge variant="outline" className="text-muted-foreground" title="در آزمون به‌صورت تشریحی می‌آید، نه چندگزینه‌ای">
              آزمون تشریحی
            </Badge>
          )}
          {card.distractors && card.distractors.length > 0 && (
            <Badge variant="outline" className="gap-1 text-muted-foreground" title="گزینه‌های غلط خودش را دارد">
              <ShuffleIcon className="size-3" />
              {faNumber(card.distractors.length)}
            </Badge>
          )}
          {card.tags.map((t) => (
            <Badge key={t} variant="secondary">
              {t}
            </Badge>
          ))}
        </div>
      </div>
    </div>
  );
}
