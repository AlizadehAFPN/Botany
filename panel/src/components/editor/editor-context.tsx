"use client";

import type { DraftImage } from "@core/draft";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import type { ImageSource } from "@/components/rich-text";

interface EditorContextValue {
  courseId: string;
  /** Every image of the course by asset key, including ones sent since the page loaded. */
  images: Map<string, DraftImage>;
  /** Images just stored, before the page has fetched them again (or after a delete: `null`). */
  noteImages: (changes: { key: string; image: DraftImage | null }[]) => void;
  imageSource: ImageSource;
  /** Every course, chapter, card and question id ever published. */
  published: Set<string>;
  /** When the latest version was published, or null if never. */
  lastPublishedAt: number | null;
  /** Tags already used in the course, for suggestions. */
  tags: string[];
}

const EditorContext = createContext<EditorContextValue | null>(null);

export function EditorProvider({
  courseId,
  images,
  published,
  lastPublishedAt,
  tags,
  children,
}: {
  courseId: string;
  images: DraftImage[];
  published: string[];
  lastPublishedAt: number | null;
  tags: string[];
  children: ReactNode;
}) {
  const [local, setLocal] = useState<Map<string, DraftImage | null>>(() => new Map());
  const noteImages = useCallback(
    (changes: { key: string; image: DraftImage | null }[]) =>
      setLocal((current) => {
        const next = new Map(current);
        for (const c of changes) next.set(c.key, c.image);
        return next;
      }),
    [],
  );
  const merged = useMemo(() => {
    const map = new Map(images.map((i) => [i.key, i]));
    for (const [key, image] of local) {
      const fromServer = map.get(key);
      // The page's own copy wins once it has the same picture (or newer).
      if (image === null) map.delete(key);
      else if (!fromServer || fromServer.sha256 !== image.sha256) map.set(key, image);
    }
    return map;
  }, [images, local]);
  const value = useMemo<EditorContextValue>(() => {
    const bySha = new Map([...merged.values()].map((i) => [i.key, i.sha256]));
    return {
      courseId,
      images: merged,
      noteImages,
      imageSource: (asset) => {
        const sha = bySha.get(asset);
        return sha ? `/api/images/${sha}` : undefined;
      },
      published: new Set(published),
      lastPublishedAt,
      tags,
    };
  }, [courseId, merged, noteImages, published, lastPublishedAt, tags]);
  return <EditorContext.Provider value={value}>{children}</EditorContext.Provider>;
}

export function useEditor(): EditorContextValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error("useEditor outside EditorProvider");
  return value;
}

/** Whether an item is not on the phones yet, or changed since the last publication. */
export function useItemStatus(id: string, updatedAt: number): "new" | "edited" | null {
  const { published, lastPublishedAt } = useEditor();
  if (!published.has(id)) return "new";
  if (lastPublishedAt !== null && updatedAt > lastPublishedAt) return "edited";
  return null;
}

/** Images directly in `<dir>/images/`, newest first. */
export function imagesIn(images: Map<string, DraftImage>, dir: string): DraftImage[] {
  const prefix = `${dir}/images/`;
  return [...images.values()].filter((i) => i.key.startsWith(prefix) && !i.key.slice(prefix.length).includes("/")).sort((a, b) => b.createdAt - a.createdAt);
}

/** How a text in `dir` links to an image: `images/name.jpg`. */
export function relativePath(dir: string, key: string): string {
  return key.startsWith(`${dir}/`) ? key.slice(dir.length + 1) : key;
}
