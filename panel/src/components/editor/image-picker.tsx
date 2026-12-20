"use client";

import { ImageIcon, UploadIcon } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { faNumber } from "@/lib/format";

import { imagesIn, relativePath, useEditor } from "./editor-context";
import { imageFiles, sendImages } from "./upload";

/** Picks an image of this folder for a text, or sends new ones (they are picked at once). */
export function ImagePicker({
  open,
  onOpenChange,
  dir,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dir: string;
  onPick: (keys: string[]) => void;
}) {
  const { courseId, images, imageSource, noteImages } = useEditor();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const list = imagesIn(images, dir);

  async function upload(files: File[]) {
    if (!files.length) return;
    setProgress("در حال آماده‌سازی…");
    const stored = await sendImages(courseId, files, { dir }, (done, total) =>
      setProgress(total > 1 ? `در حال فرستادن ${faNumber(Math.min(done + 1, total))} از ${faNumber(total)}…` : "در حال فرستادن…"),
    );
    setProgress(null);
    if (!stored.length) return;
    noteImages(stored.map((image) => ({ key: image.key, image })));
    onPick(stored.map((i) => i.key));
  }

  return (
    <Dialog open={open} onOpenChange={(next) => progress === null && onOpenChange(next)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>افزودن عکس</DialogTitle>
          <DialogDescription>یکی از عکس‌های همین سرفصل را انتخاب کن، یا عکس تازه بفرست. می‌توانی عکس را مستقیم در متن بچسبانی یا رها کنی.</DialogDescription>
        </DialogHeader>

        <div
          className="grid max-h-[55vh] grid-cols-2 gap-3 overflow-y-auto p-0.5 sm:grid-cols-3"
          onDragOver={(e) => {
            if ([...e.dataTransfer.types].includes("Files")) e.preventDefault();
          }}
          onDrop={(e) => {
            const files = imageFiles(e.dataTransfer?.files);
            if (files.length) {
              e.preventDefault();
              void upload(files);
            }
          }}
        >
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={progress !== null}
            className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground focus-visible:outline-2 disabled:opacity-60"
          >
            {progress ? <Spinner /> : <UploadIcon className="size-5" />}
            {progress ?? "فرستادن عکس تازه"}
          </button>
          {list.map((image) => {
            const name = relativePath(dir, image.key);
            return (
              <button
                key={image.key}
                type="button"
                onClick={() => onPick([image.key])}
                disabled={progress !== null}
                className="group overflow-hidden rounded-lg bg-card text-start ring-1 ring-foreground/10 transition hover:ring-2 hover:ring-primary focus-visible:outline-2"
              >
                <span className="flex aspect-[4/3] items-center justify-center bg-muted">
                  {imageSource(image.key) ? (
                    <Image
                      src={imageSource(image.key)!}
                      alt=""
                      width={image.width}
                      height={image.height}
                      unoptimized
                      loading="lazy"
                      className="size-full object-contain"
                    />
                  ) : (
                    <ImageIcon className="size-6 text-muted-foreground" />
                  )}
                </span>
                <span dir="ltr" className="block truncate px-2 py-1.5 text-start font-mono text-[11px] text-muted-foreground">
                  {name.replace(/^images\//, "")}
                </span>
              </button>
            );
          })}
        </div>
        {list.length === 0 && <p className="text-center text-sm text-muted-foreground">این سرفصل هنوز عکسی ندارد.</p>}

        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/heic"
          multiple
          hidden
          onChange={(e) => {
            const files = imageFiles(e.target.files);
            e.target.value = "";
            void upload(files);
          }}
        />
        <div className="flex justify-end">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={progress !== null}>
            بستن
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
