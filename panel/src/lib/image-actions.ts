"use server";

/**
 * Course images. The browser prepares a file (lib/image-prepare.ts: shrinks big photos, drops
 * their location data) and sends it here; this side checks what it really is, measures it,
 * fingerprints it and stores it on the server under the chapter's `images/` folder.
 */
import type { DraftImage } from "@core/draft";
import { createHash } from "node:crypto";
import { imageSize } from "image-size";

import type { ActionResult } from "./action-result";
import { ApiError, api } from "./server/api";
import { attempt, badField, checkSlug, text } from "./server/attempt";
import { requireAdmin } from "./server/session";

/** A Vercel function takes at most 4.5 MB per request; the browser keeps files under this. */
const MAX_UPLOAD = 4_000_000;

/** What the bytes are, whatever the file claims. Only what the app can show. */
function sniff(b: Uint8Array): { type: DraftImage["contentType"]; ext: string } | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: ".jpg" };
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return { type: "image/png", ext: ".png" };
  if (ascii(0, 4) === "GIF8") return { type: "image/gif", ext: ".gif" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { type: "image/webp", ext: ".webp" };
  return null;
}

/** A file name as a plain, link-safe name: `Fig 2.5 (Nucleus).JPG` → `fig-2-5-nucleus`. */
function plainName(name: string): string {
  return name
    .replace(/\.[^.]*$/, "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}

function freeKey(dir: string, base: string, ext: string, taken: Set<string>): string {
  for (let n = 1; ; n++) {
    const key = `${dir}/${n === 1 ? base : `${base}-${n}`}${ext}`;
    if (!taken.has(key)) return key;
  }
}

const isKey = (v: unknown): v is string => typeof v === "string" && v.startsWith("courses/") && v.length <= 400 && !v.split("/").some((p) => p === "" || p === "." || p === "..");

/**
 * Form fields: `file`; then either `dir` (an asset directory of this course: the course's own or
 * a chapter's) and `name`, for a new image, or `replace`, the key of an image to give new bytes
 * (every text that shows it then shows the new one).
 */
export async function uploadImage(courseId: string, form: FormData): Promise<ActionResult<DraftImage>> {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    const file = form.get("file");
    if (!(file instanceof Blob) || file.size === 0) badField("file");
    if (file.size > MAX_UPLOAD) throw new ApiError(413, "too_large", null);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniff(bytes);
    if (!kind) throw new ApiError(400, "not_an_image", null);
    let width: number;
    let height: number;
    try {
      const size = imageSize(bytes);
      if (!size.width || !size.height) throw new Error("no size");
      // Turned photos are drawn upright everywhere, so their sides swap.
      [width, height] = (size.orientation ?? 1) >= 5 ? [size.height, size.width] : [size.width, size.height];
    } catch {
      throw new ApiError(400, "not_an_image", null);
    }
    const sha256 = createHash("sha256").update(bytes).digest("hex");

    const { draft } = await api.course(courseId);
    const replace = form.get("replace");
    let key: string;
    if (typeof replace === "string" && replace) {
      if (!draft.images.some((i) => i.key === replace)) throw new ApiError(404, "image_not_found", null);
      key = replace;
    } else {
      const dir = form.get("dir");
      if (typeof dir !== "string" || ![draft.course.assetDir, ...draft.chapters.map((c) => c.assetDir)].includes(dir)) badField("dir");
      const base = plainName(text(form.get("name"), 200)) || `image-${sha256.slice(0, 8)}`;
      key = freeKey(`${dir}/images`, base, kind.ext, new Set(draft.images.map((i) => i.key)));
    }

    await api.putBlob(sha256, bytes, kind.type);
    const image = await api.putImage(courseId, { key, sha256, bytes: bytes.length, width, height, contentType: kind.type });

    // A numbered image replaced by one of another size: its badges move with the picture.
    const figure = draft.figures.find((f) => f.imageKey === key);
    if (figure && (figure.width !== width || figure.height !== height)) {
      const sx = width / figure.width;
      const sy = height / figure.height;
      await api.putFigure(courseId, {
        imageKey: key,
        chapterId: figure.chapterId,
        width,
        height,
        radius: Math.max(1, Math.round(figure.radius * Math.min(sx, sy) * 10) / 10),
        labels: figure.labels.map((l) => ({ ...l, x: Math.round(l.x * sx), y: Math.round(l.y * sy) })),
      });
    }
    return image;
  });
}

/** The course stops listing the image (and its numbered labels); published versions keep theirs. */
export async function deleteImage(courseId: string, key: string) {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    if (!isKey(key)) throw new ApiError(404, "image_not_found", null);
    await api.deleteImage(courseId, key);
    return null;
  });
}

export interface FigureInput {
  imageKey: string;
  chapterId: string;
  /** Tap radius around each number, in image pixels. */
  radius: number;
  labels: { n: number; x: number; y: number; name: string }[];
}

/** The numbers on a numbered image: where each sits (image pixels) and the name it stands for. */
export async function saveFigure(courseId: string, input: FigureInput) {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    checkSlug(input.chapterId, "chapter_not_found");
    if (!isKey(input.imageKey)) throw new ApiError(404, "image_not_found", null);
    const { draft } = await api.course(courseId);
    const image = draft.images.find((i) => i.key === input.imageKey);
    if (!image) throw new ApiError(404, "image_not_found", null);
    if (!draft.chapters.some((c) => c.localId === input.chapterId)) throw new ApiError(404, "chapter_not_found", null);
    const radius = Number(input.radius);
    if (!Number.isFinite(radius) || radius < 2 || radius > Math.max(image.width, image.height) / 2) badField("radius");
    if (!Array.isArray(input.labels) || input.labels.length === 0 || input.labels.length > 500) badField("labels");
    const seen = new Set<number>();
    const labels = input.labels.map((l) => {
      const n = Number(l.n);
      const x = Math.round(Number(l.x));
      const y = Math.round(Number(l.y));
      const name = text(l.name, 300);
      if (!Number.isInteger(n) || n < 1 || n > 999 || seen.has(n)) badField("labels.n");
      if (!(x >= 0 && x <= image.width && y >= 0 && y <= image.height)) badField("labels");
      if (!name) badField("labels.name");
      seen.add(n);
      return { n, x, y, name };
    });
    labels.sort((a, b) => a.n - b.n);
    await api.putFigure(courseId, {
      imageKey: image.key,
      chapterId: input.chapterId,
      width: image.width,
      height: image.height,
      radius: Math.round(radius * 10) / 10,
      labels,
    });
    return null;
  });
}

export async function deleteFigure(courseId: string, imageKey: string) {
  await requireAdmin();
  return attempt(async () => {
    checkSlug(courseId, "course_not_found");
    if (!isKey(imageKey)) throw new ApiError(404, "figure_not_found", null);
    await api.deleteFigure(courseId, imageKey);
    return null;
  });
}
