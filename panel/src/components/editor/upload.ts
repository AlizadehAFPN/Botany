"use client";

import type { DraftImage } from "@core/draft";
import { toast } from "sonner";

import { uploadImage } from "@/lib/image-actions";
import { ImageError, prepareImage } from "@/lib/image-prepare";

/**
 * Prepares and sends image files one by one, as new images in `dir` or as new bytes for the
 * image `replace`. Answers the images stored; a file that fails gets its own message.
 */
export async function sendImages(
  courseId: string,
  files: File[],
  target: { dir: string } | { replace: string },
  onProgress?: (done: number, total: number) => void,
): Promise<DraftImage[]> {
  const stored: DraftImage[] = [];
  for (const [index, file] of files.entries()) {
    onProgress?.(index, files.length);
    try {
      const blob = await prepareImage(file);
      const form = new FormData();
      form.set("file", blob, file.name);
      if ("dir" in target) {
        form.set("dir", target.dir);
        form.set("name", file.name);
      } else form.set("replace", target.replace);
      const result = await uploadImage(courseId, form);
      if (result.ok) stored.push(result.value);
      else toast.error(`«${file.name}»: ${result.error}`);
    } catch (e) {
      toast.error(e instanceof ImageError ? e.message : `«${file.name}» فرستاده نشد. اتصال را بررسی کن و دوباره امتحان کن.`);
    }
  }
  onProgress?.(files.length, files.length);
  return stored;
}

/** Image files among dropped or pasted ones. */
export const imageFiles = (list: FileList | null | undefined): File[] => [...(list ?? [])].filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|heic)$/i.test(f.name));
