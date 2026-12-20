"use client";

import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  EllipsisIcon,
  FolderInputIcon,
  FolderPlusIcon,
  ListTreeIcon,
  PencilIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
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
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { deleteChapter, moveChapter, moveChapterToGroup, moveGroup, renameGroup, setChapterArchived, startGroups } from "@/lib/chapter-actions";
import { faNumber } from "@/lib/format";
import type { Group } from "@/lib/parts";
import { cn } from "@/lib/utils";

import { NewChapterDialog } from "./new-chapter-dialog";
import { TitleDialog } from "./title-dialog";

export interface ChapterSummary {
  localId: string;
  title: string;
  section: string | null;
  position: number;
  archived: boolean;
  cards: number;
  questions: number;
  figures: number;
  /** On the phones already (some version had it). */
  published: boolean;
  /** Nothing in it was ever published, so it can be deleted. */
  deletable: boolean;
}

type Prompt = { kind: "rename"; group: number; title: string } | { kind: "newGroup"; chapter: string } | { kind: "start" } | null;

/**
 * The course's chapters in reading order. In a course with groups, each group is a heading
 * and chapters move within and between groups; every chapter that is not archived must be in a
 * group, and the list says so when one is not.
 */
export function ChapterList({ courseId, groups, chapters }: { courseId: string; groups: Group[] | null; chapters: ChapterSummary[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [deleting, setDeleting] = useState<ChapterSummary | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const byId = new Map(chapters.map((c) => [c.localId, c]));
  const active = chapters.filter((c) => !c.archived);
  const archived = chapters.filter((c) => c.archived);
  const grouped = !!groups?.length;

  // Reading order: by groups when there are any, otherwise by position.
  const sections: {
    title: string | null;
    index: number;
    items: ChapterSummary[];
  }[] = grouped
    ? groups!.map((g, index) => ({
        title: g.title,
        index,
        items: g.chapters.map((id) => byId.get(id)).filter((c): c is ChapterSummary => !!c && !c.archived),
      }))
    : [
        {
          title: null,
          index: -1,
          items: [...active].sort((a, b) => a.position - b.position),
        },
      ];
  const placed = new Set(sections.flatMap((s) => s.items.map((c) => c.localId)));
  const loose = grouped ? active.filter((c) => !placed.has(c.localId)) : [];
  const order = sections.flatMap((s) => s.items);
  const href = (localId: string) => `/courses/${encodeURIComponent(courseId)}/chapters/${encodeURIComponent(localId)}`;

  const run = (work: () => Promise<{ ok: boolean; error?: string }>, done?: string) =>
    start(async () => {
      const result = await work();
      if (!result.ok) toast.error(result.error);
      else if (done) toast.success(done);
    });

  function archive(chapter: ChapterSummary, next: boolean) {
    start(async () => {
      const result = await setChapterArchived(courseId, chapter.localId, next);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (next)
        toast.success(`«${chapter.title}» بایگانی شد؛ در انتشار بعدی از گوشی‌ها برداشته می‌شود.`, {
          duration: 10_000,
          action: {
            label: "برگرداندن",
            onClick: () =>
              void setChapterArchived(courseId, chapter.localId, false).then((r) => (r.ok ? toast.success(`«${chapter.title}» برگشت.`) : toast.error(r.error))),
          },
        });
      else toast.success(result.value.group ? `«${chapter.title}» به گروه «${result.value.group}» برگشت.` : `«${chapter.title}» برگشت.`);
    });
  }

  function row(chapter: ChapterSummary, number: number | null) {
    const at = order.findIndex((c) => c.localId === chapter.localId);
    const group = grouped ? groups!.findIndex((g) => g.chapters.includes(chapter.localId)) : -1;
    return (
      <TableRow
        key={chapter.localId}
        className={cn("cursor-pointer", chapter.archived && "opacity-60")}
        onClick={(e) => {
          // Clicks in the row's menu reach here too (React passes them up from the popup), so
          // only a click that is really on the row, and not on one of its controls, opens it.
          const target = e.target as Element;
          if (e.currentTarget.contains(target) && !target.closest("a,button,[role=menuitem]")) router.push(href(chapter.localId));
        }}
      >
        <TableCell className="ps-4 text-center text-muted-foreground tabular-nums">{number === null ? "–" : faNumber(number)}</TableCell>
        <TableCell>
          <Link href={href(chapter.localId)} className="block font-medium whitespace-normal hover:underline focus-visible:outline-2">
            {chapter.title}
          </Link>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            {chapter.section && <span>بخش {chapter.section}</span>}
            <span className="ltr-text font-mono">{chapter.localId}</span>
          </span>
        </TableCell>
        <TableCell className="text-center tabular-nums">{faNumber(chapter.cards)}</TableCell>
        <TableCell className="hidden text-center tabular-nums @lg/main:table-cell">{faNumber(chapter.questions)}</TableCell>
        <TableCell className="hidden text-center tabular-nums @2xl/main:table-cell">{faNumber(chapter.figures)}</TableCell>
        <TableCell className="hidden @xl/main:table-cell">
          {chapter.archived ? (
            <Badge variant="secondary">بایگانی</Badge>
          ) : chapter.published ? (
            <Badge className="bg-success-soft text-success">منتشرشده</Badge>
          ) : (
            <Badge className="bg-gold-soft text-gold">تازه</Badge>
          )}
        </TableCell>
        <TableCell className="pe-2">
          <div className="flex items-center justify-end gap-0.5">
            {!chapter.archived && (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="hidden @md/main:inline-flex"
                  disabled={pending || at <= 0 || (grouped && group < 0)}
                  onClick={() => run(() => moveChapter(courseId, chapter.localId, -1))}
                  aria-label={`بالا بردن «${chapter.title}»`}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="hidden @md/main:inline-flex"
                  disabled={pending || at < 0 || at >= order.length - 1 || (grouped && group < 0)}
                  onClick={() => run(() => moveChapter(courseId, chapter.localId, 1))}
                  aria-label={`پایین بردن «${chapter.title}»`}
                >
                  <ArrowDownIcon />
                </Button>
              </>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`کارهای «${chapter.title}»`} disabled={pending} />}>
                <EllipsisIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem onClick={() => router.push(href(chapter.localId))}>
                  <PencilIcon />
                  ویرایش
                </DropdownMenuItem>
                {!chapter.archived && (
                  <>
                    <DropdownMenuItem disabled={at <= 0} onClick={() => run(() => moveChapter(courseId, chapter.localId, -1))}>
                      <ArrowUpIcon />
                      یکی بالاتر
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={at < 0 || at >= order.length - 1} onClick={() => run(() => moveChapter(courseId, chapter.localId, 1))}>
                      <ArrowDownIcon />
                      یکی پایین‌تر
                    </DropdownMenuItem>
                  </>
                )}
                {grouped && !chapter.archived && (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <FolderInputIcon />
                      انتقال به گروه
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="max-h-80 w-64 overflow-y-auto">
                      {groups!.length > 1 && (
                        <>
                          <DropdownMenuGroup>
                            <DropdownMenuLabel>به آخر گروه می‌رود</DropdownMenuLabel>
                            {groups!.map((g, i) =>
                              i === group ? null : (
                                <DropdownMenuItem
                                  key={i}
                                  onClick={() => run(() => moveChapterToGroup(courseId, chapter.localId, i, ""), `به «${g.title}» رفت.`)}
                                >
                                  <span className="truncate">{g.title}</span>
                                </DropdownMenuItem>
                              ),
                            )}
                          </DropdownMenuGroup>
                          <DropdownMenuSeparator />
                        </>
                      )}
                      <DropdownMenuItem
                        onClick={() =>
                          setPrompt({
                            kind: "newGroup",
                            chapter: chapter.localId,
                          })
                        }
                      >
                        <FolderPlusIcon />
                        گروه تازه…
                      </DropdownMenuItem>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => archive(chapter, !chapter.archived)}>
                  {chapter.archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
                  {chapter.archived ? "برگرداندن از بایگانی" : "بایگانی"}
                </DropdownMenuItem>
                {chapter.deletable && (
                  <DropdownMenuItem variant="destructive" onClick={() => setDeleting(chapter)}>
                    <Trash2Icon />
                    حذف
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </TableCell>
      </TableRow>
    );
  }

  let number = 0;

  return (
    <div className="space-y-4">
      {chapters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-muted-foreground">
            {faNumber(active.length)} سرفصل
            {grouped ? ` در ${faNumber(groups!.length)} گروه` : ""}. برای نوشتن متن، کارت، سوال و عکس روی هر سرفصل بزن.
          </p>
          <div className="ms-auto flex items-center gap-2">
            {!grouped && active.length > 1 && (
              <Button variant="outline" onClick={() => setPrompt({ kind: "start" })} disabled={pending}>
                <ListTreeIcon />
                گروه‌بندی
              </Button>
            )}
            <NewChapterDialog courseId={courseId} groups={groups} taken={chapters.map((c) => c.localId)} count={chapters.length} />
          </div>
        </div>
      )}

      {chapters.length === 0 ? (
        <Empty className="rounded-xl border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ListTreeIcon />
            </EmptyMedia>
            <EmptyTitle>این درس هنوز سرفصلی ندارد</EmptyTitle>
            <EmptyDescription>هر سرفصل یک متن خلاصه دارد و کارت‌ها و سوال‌ها و عکس‌هایش. اولین سرفصل را بساز.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <NewChapterDialog courseId={courseId} groups={groups} taken={[]} count={0} />
          </EmptyContent>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-12 ps-4 text-center">#</TableHead>
                <TableHead>سرفصل</TableHead>
                <TableHead className="text-center">کارت</TableHead>
                <TableHead className="hidden text-center @lg/main:table-cell">سوال</TableHead>
                <TableHead className="hidden text-center @2xl/main:table-cell">شکل شماره‌دار</TableHead>
                <TableHead className="hidden @xl/main:table-cell">وضعیت</TableHead>
                <TableHead className="w-10 pe-2">
                  <span className="sr-only">کارها</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sections.map((s) => (
                <Fragment key={s.index}>
                  {s.title !== null && (
                    <TableRow className="bg-muted/50 hover:bg-muted/50">
                      <TableCell colSpan={7} className="ps-4 pe-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold whitespace-normal">{s.title}</span>
                          <span className="text-xs text-muted-foreground">{faNumber(s.items.length)} سرفصل</span>
                          <div className="ms-auto flex items-center gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() =>
                                setPrompt({
                                  kind: "rename",
                                  group: s.index,
                                  title: s.title!,
                                })
                              }
                              aria-label={`تغییر نام گروه «${s.title}»`}
                            >
                              <PencilIcon />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              disabled={pending || s.index === 0}
                              onClick={() => run(() => moveGroup(courseId, s.index, -1))}
                              aria-label={`بالا بردن گروه «${s.title}»`}
                            >
                              <ArrowUpIcon />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              disabled={pending || s.index === sections.length - 1}
                              onClick={() => run(() => moveGroup(courseId, s.index, 1))}
                              aria-label={`پایین بردن گروه «${s.title}»`}
                            >
                              <ArrowDownIcon />
                            </Button>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                  {s.items.map((c) => row(c, ++number))}
                </Fragment>
              ))}
              {loose.length > 0 && (
                <>
                  <TableRow className="bg-warning-soft hover:bg-warning-soft">
                    <TableCell colSpan={7} className="ps-4 whitespace-normal text-warning">
                      <span className="flex items-start gap-2 text-sm">
                        <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
                        این سرفصل‌ها در هیچ گروهی نیستند؛ تا هر کدام را از منوی کنارش به گروهی نبری، درس منتشر نمی‌شود.
                      </span>
                    </TableCell>
                  </TableRow>
                  {loose.map((c) => row(c, null))}
                </>
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {archived.length > 0 && (
        <div className="space-y-2">
          <Button variant="ghost" size="sm" onClick={() => setShowArchived((s) => !s)} aria-expanded={showArchived} className="text-muted-foreground">
            <ArchiveIcon />
            بایگانی‌شده ({faNumber(archived.length)})
            <ChevronDownIcon className={cn("transition-transform", showArchived && "rotate-180")} />
          </Button>
          {showArchived && (
            <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
              <Table>
                <TableBody>{archived.map((c) => row(c, null))}</TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {prompt?.kind === "rename" && (
        <TitleDialog
          open
          onOpenChange={(open) => !open && setPrompt(null)}
          title="نام گروه"
          label="نام"
          initial={prompt.title}
          confirm="ذخیره"
          action={(title) => renameGroup(courseId, prompt.group, title)}
          success="نام گروه عوض شد."
        />
      )}
      {prompt?.kind === "newGroup" && (
        <TitleDialog
          open
          onOpenChange={(open) => !open && setPrompt(null)}
          title="گروه تازه"
          description="گروه تازه آخر فهرست ساخته می‌شود و این سرفصل در آن می‌رود."
          label="نام گروه"
          placeholder="مثلاً فصل سوم: بافت‌ها"
          confirm="ساختن و انتقال"
          action={(title) => moveChapterToGroup(courseId, prompt.chapter, null, title)}
          success="گروه ساخته شد."
        />
      )}
      {prompt?.kind === "start" && (
        <TitleDialog
          open
          onOpenChange={(open) => !open && setPrompt(null)}
          title="گروه‌بندی سرفصل‌ها"
          description="همهٔ سرفصل‌ها با همین ترتیب در یک گروه می‌روند؛ بعد می‌توانی گروه‌های دیگر بسازی و سرفصل‌ها را جابه‌جا کنی. در اپ، گروه‌ها مثل فصل‌های کتاب دیده می‌شوند."
          label="نام اولین گروه"
          placeholder="مثلاً فصل اول"
          confirm="گروه‌بندی"
          action={(title) => startGroups(courseId, title)}
          success="سرفصل‌ها گروه‌بندی شدند."
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={deleting ? `«${deleting.title}» حذف شود؟` : ""}
        description="سرفصل با متن، کارت‌ها، سوال‌ها و شماره‌گذاری عکس‌هایش برای همیشه پاک می‌شود و برنمی‌گردد."
        confirm="حذف برای همیشه"
        destructive
        action={() => deleteChapter(courseId, deleting!.localId)}
        success="سرفصل حذف شد."
      />
    </div>
  );
}
