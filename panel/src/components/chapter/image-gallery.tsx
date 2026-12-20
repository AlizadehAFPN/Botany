"use client";

import type { DraftCard, DraftChapter, DraftFigure, DraftImage, DraftQuestion } from "@core/draft";
import { CopyIcon, EllipsisIcon, HashIcon, ImagesIcon, RefreshCwIcon, Trash2Icon, UploadIcon } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { faNumber } from "@/lib/format";
import { deleteImage } from "@/lib/image-actions";
import { cn } from "@/lib/utils";

import { imagesIn, relativePath, useEditor } from "../editor/editor-context";
import { imageFiles, sendImages } from "../editor/upload";
import { FigureEditor } from "./figure-editor";

const kb = (bytes: number) => (bytes >= 1_000_000 ? `${(bytes / 1_000_000).toLocaleString("fa-IR", { maximumFractionDigits: 1 })} مگابایت` : `${faNumber(Math.max(1, Math.round(bytes / 1000)))} کیلوبایت`);

/**
 * The chapter's images: send new ones, see where each is used, give one a new picture
 * (everything that shows it follows), mark the numbers on a numbered figure, or remove one.
 */
export function ImageGallery({
  chapter,
  cards,
  questions,
  figures,
}: {
  chapter: DraftChapter;
  cards: DraftCard[];
  questions: DraftQuestion[];
  figures: DraftFigure[];
}) {
  const { courseId, images, imageSource, noteImages } = useEditor();
  const input = useRef<HTMLInputElement>(null);
  const replacing = useRef<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [deleting, setDeleting] = useState<DraftImage | null>(null);
  const [labeling, setLabeling] = useState<DraftImage | null>(null);
  const dir = chapter.assetDir;
  const list = imagesIn(images, dir);

  /** Every Markdown text of the chapter, to count where each image is used. */
  const texts = [
    chapter.summary,
    ...cards.filter((c) => !c.archived).flatMap((c) => [c.front, c.back, ...(c.distractors ?? [])]),
    ...questions.filter((q) => !q.archived).flatMap((q) => [q.prompt, q.explanation ?? "", ...(q.options ?? []), typeof q.answer === "string" ? q.answer : ""]),
  ];
  const uses = (image: DraftImage) => {
    const path = relativePath(dir, image.key);
    const forms = [`(${path})`, `(${encodeURI(path)})`, `(./${path})`];
    return texts.filter((t) => forms.some((f) => t.includes(f))).length;
  };

  async function send(files: File[], target: { dir: string } | { replace: string }) {
    if (!files.length) return;
    setProgress("در حال آماده‌سازی…");
    const stored = await sendImages(courseId, files, target, (done, total) =>
      setProgress(total > 1 ? `در حال فرستادن ${faNumber(Math.min(done + 1, total))} از ${faNumber(total)}…` : "در حال فرستادن…"),
    );
    setProgress(null);
    if (!stored.length) return;
    noteImages(stored.map((image) => ({ key: image.key, image })));
    toast.success("replace" in target ? "عکس عوض شد؛ هر جا که نشانش می‌دادی، عکس تازه دیده می‌شود." : stored.length > 1 ? `${faNumber(stored.length)} عکس اضافه شد.` : "عکس اضافه شد.");
  }

  function pick(replace: string | null) {
    replacing.current = replace;
    if (input.current) {
      input.current.multiple = replace === null;
      input.current.click();
    }
  }

  function copy(image: DraftImage) {
    const text = `![](${encodeURI(relativePath(dir, image.key))})`;
    navigator.clipboard.writeText(text).then(
      () => toast.success("آدرس عکس کپی شد؛ در متن بچسبان."),
      () => toast.error("کپی نشد."),
    );
  }

  const figureOf = (key: string) => figures.find((f) => f.imageKey === key);

  return (
    <div
      className={cn("space-y-4 rounded-xl transition-shadow", dragging && "ring-2 ring-primary ring-offset-4 ring-offset-background")}
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        setDragging(false);
        const files = imageFiles(e.dataTransfer?.files);
        if (files.length) {
          e.preventDefault();
          void send(files, { dir });
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">
          عکس‌ها را اینجا رها کن یا بفرست. عکس‌های بزرگ کوچک می‌شوند و اطلاعات پنهان دوربین (مثل جای عکاسی) پاک می‌شود.
        </p>
        <Button className="ms-auto" onClick={() => pick(null)} disabled={progress !== null}>
          {progress ? <Spinner /> : <UploadIcon />}
          {progress ?? "فرستادن عکس"}
        </Button>
      </div>

      {list.length === 0 ? (
        <Empty className="rounded-xl border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ImagesIcon />
            </EmptyMedia>
            <EmptyTitle>این سرفصل هنوز عکسی ندارد</EmptyTitle>
            <EmptyDescription>عکس‌ها را بفرست، بعد در متن، کارت یا سوال با دکمهٔ «عکس» بگذارشان. برای شکل‌های شماره‌دار، شماره‌ها را هم اینجا مشخص کن.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => pick(null)} disabled={progress !== null}>
              <UploadIcon />
              فرستادن عکس
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="grid grid-cols-1 gap-3 @md/main:grid-cols-2 @3xl/main:grid-cols-3 @5xl/main:grid-cols-4">
          {list.map((image) => {
            const used = uses(image);
            const figure = figureOf(image.key);
            const src = imageSource(image.key);
            return (
              <li key={image.key} className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
                <button
                  type="button"
                  onClick={() => setLabeling(image)}
                  className="relative flex aspect-[4/3] w-full items-center justify-center bg-muted focus-visible:outline-2"
                  aria-label={`شماره‌های ${relativePath(dir, image.key)}`}
                >
                  {src && (
                    <Image src={src} alt="" width={image.width} height={image.height} unoptimized loading="lazy" className="size-full object-contain" />
                  )}
                  {figure && (
                    <Badge className="absolute top-2 start-2 gap-1 bg-primary text-primary-foreground">
                      <HashIcon className="size-3" />
                      {faNumber(figure.labels.length)} شماره
                    </Badge>
                  )}
                </button>
                <div className="flex items-start gap-2 p-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p dir="ltr" className="truncate text-start font-mono text-xs" title={relativePath(dir, image.key)}>
                      {relativePath(dir, image.key).replace(/^images\//, "")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {faNumber(image.width)}×{faNumber(image.height)} · {kb(image.bytes)}
                    </p>
                    <p className={cn("text-xs", used ? "text-muted-foreground" : "text-warning")}>
                      {used ? `در ${faNumber(used)} متن` : "هنوز جایی استفاده نشده"}
                    </p>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="کارهای عکس" disabled={progress !== null} />}>
                      <EllipsisIcon />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-60">
                      <DropdownMenuItem onClick={() => copy(image)}>
                        <CopyIcon />
                        کپی آدرس برای متن
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setLabeling(image)}>
                        <HashIcon />
                        {figure ? "ویرایش شماره‌ها" : "شماره‌گذاری (شکل شماره‌دار)"}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => pick(image.key)}>
                        <RefreshCwIcon />
                        عوض کردن با عکس دیگر
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onClick={() => setDeleting(image)}>
                        <Trash2Icon />
                        حذف
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/heic"
        hidden
        onChange={(e) => {
          const files = imageFiles(e.target.files);
          e.target.value = "";
          const replace = replacing.current;
          void send(replace ? files.slice(0, 1) : files, replace ? { replace } : { dir });
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="این عکس حذف شود؟"
        description={
          deleting && (
            <div className="space-y-2">
              <p>
                {uses(deleting)
                  ? `این عکس در ${faNumber(uses(deleting))} متن به کار رفته؛ آن‌جاها به‌جایش فقط عنوانش دیده می‌شود و انتشار تا درست کردنشان خطا می‌دهد.`
                  : "این عکس جایی به کار نرفته است."}
                {figureOf(deleting.key) && " شماره‌گذاری‌اش هم پاک می‌شود."}
              </p>
              <p>نسخه‌هایی که قبلاً منتشر شده‌اند عکسشان را نگه می‌دارند.</p>
            </div>
          )
        }
        confirm="حذف"
        destructive
        action={async () => {
          const target = deleting!;
          const result = await deleteImage(courseId, target.key);
          if (result.ok) noteImages([{ key: target.key, image: null }]);
          return result;
        }}
        success="عکس حذف شد."
      />

      {labeling && (
        <FigureEditor
          key={labeling.key}
          image={images.get(labeling.key) ?? labeling}
          figure={figureOf(labeling.key)}
          chapterId={chapter.localId}
          onClose={() => setLabeling(null)}
        />
      )}
    </div>
  );
}
