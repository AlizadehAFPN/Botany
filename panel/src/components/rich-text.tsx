import type { Block, Inline, RichText as RichTextValue } from "@core/types";
import { ImageIcon } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Where an image (by asset key) can be loaded from, or undefined to show its caption instead. */
export type ImageSource = (asset: string) => string | undefined;

/**
 * Compiled course text (packages/content-core), drawn the way the app draws it, simply.
 * Images are drawn when `imageSource` can find them (the editors' previews), otherwise
 * shown as their caption.
 */
export function RichText({
  value,
  className,
  imageSource,
}: {
  value: RichTextValue | null | undefined;
  className?: string;
  imageSource?: ImageSource;
}) {
  if (!value?.length) return null;
  return <div className={cn("space-y-2 leading-7", className)}>{value.map((b, i) => renderBlock(b, i, imageSource))}</div>;
}

function renderInline(runs: Inline[]): ReactNode {
  return runs.map((r, i) => {
    let node: ReactNode = r.text;
    if (r.code) node = <code className="rounded bg-muted px-1 font-mono text-[0.9em]">{node}</code>;
    if (r.bold) node = <strong>{node}</strong>;
    if (r.italic) node = <em>{node}</em>;
    if (r.strike) node = <s>{node}</s>;
    if (r.href)
      node = (
        <a href={r.href} target="_blank" rel="noreferrer noopener" className="text-primary underline underline-offset-2">
          {node}
        </a>
      );
    return <span key={i}>{node}</span>;
  });
}

const CALLOUT_TONE: Record<string, string> = {
  warning: "border-warning/40 bg-warning-soft",
  important: "border-destructive/40 bg-danger-soft",
  tip: "border-success/40 bg-success-soft",
  definition: "border-primary/40 bg-primary-soft",
};

function renderBlock(block: Block, key: number, images?: ImageSource): ReactNode {
  switch (block.type) {
    case "heading":
      return (
        <p key={key} dir="auto" className="font-bold">
          {renderInline(block.content)}
        </p>
      );
    case "paragraph":
      return (
        <p key={key} dir="auto">
          {renderInline(block.content)}
        </p>
      );
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag key={key} start={block.ordered ? block.start : undefined} className={cn("space-y-1 ps-5", block.ordered ? "list-decimal" : "list-disc")}>
          {block.items.map((item, i) => (
            <li key={i}>{item.map((b, j) => renderBlock(b, j, images))}</li>
          ))}
        </Tag>
      );
    }
    case "quote":
      return (
        <blockquote key={key} className="border-s-2 ps-3 text-muted-foreground">
          {block.children.map((b, i) => renderBlock(b, i, images))}
        </blockquote>
      );
    case "callout":
      return (
        <div key={key} className={cn("space-y-1 rounded-lg border p-3", CALLOUT_TONE[block.variant] ?? "border-info/40 bg-info-soft")}>
          {block.title && <p className="font-medium">{block.title}</p>}
          {block.children.map((b, i) => renderBlock(b, i, images))}
        </div>
      );
    case "image": {
      const src = images?.(block.asset);
      if (src)
        return (
          <figure key={key} className="space-y-1">
            <Image
              src={src}
              alt={block.alt}
              width={block.width}
              height={block.height}
              unoptimized
              className="h-auto max-h-96 w-auto max-w-full rounded-lg bg-muted object-contain"
            />
            {block.alt && <figcaption className="text-xs text-muted-foreground">{block.alt}</figcaption>}
          </figure>
        );
      return (
        <p key={key} className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <ImageIcon className="size-4" />
          {block.alt ? `تصویر: ${block.alt}` : "تصویر"}
        </p>
      );
    }
    case "code":
      return (
        <pre key={key} dir="ltr" className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-sm">
          {block.text}
        </pre>
      );
    case "table":
      return (
        <div key={key} className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                {block.header.map((cell, i) => (
                  <th key={i} className="border px-2 py-1 text-start font-medium">
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} className="border px-2 py-1">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "divider":
      return <hr key={key} />;
  }
}
