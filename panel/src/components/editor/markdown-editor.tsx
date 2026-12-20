"use client";

import {
  BoldIcon,
  EyeIcon,
  Heading2Icon,
  ImagePlusIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  MessageSquareQuoteIcon,
  PencilIcon,
  TableIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";

import { RichText } from "@/components/rich-text";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { faNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

import { relativePath, useEditor } from "./editor-context";
import { ImagePicker } from "./image-picker";
import { previewMarkdown } from "./markdown";
import { imageFiles, sendImages } from "./upload";

/** The boxes the app draws (`> [!تعریف] عنوان`), by the word that makes them. */
const CALLOUTS = [
  { word: "تعریف", label: "تعریف", hint: "تعریف یک اصطلاح" },
  { word: "جزوه", label: "جزوه", hint: "خلاصهٔ جزوهٔ کلاس" },
  { word: "نکته", label: "نکته", hint: "توضیح کنار متن" },
  { word: "مهم", label: "مهم", hint: "چیزی که نباید فراموش شود" },
  { word: "هشدار", label: "هشدار", hint: "اشتباه رایج" },
  { word: "مثال", label: "مثال", hint: "یک نمونه" },
  { word: "ترفند", label: "ترفند", hint: "راه به خاطر سپردن" },
];

interface Edit {
  /** The range replaced, and what replaces it. */
  from: number;
  to: number;
  insert: string;
  /** Selection afterwards, relative to `from`. */
  select: [number, number];
}

export interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** The folder images in this text are relative to (the chapter's, or the course's for its description). */
  dir: string;
  label: string;
  id?: string;
  placeholder?: string;
  rows?: number;
  autoFocus?: boolean;
  invalid?: boolean;
  /** `split`: text and preview side by side on wide screens (long texts); `tabs`: one at a time. */
  layout?: "split" | "tabs";
  /** ⌘/Ctrl + Enter. */
  onSubmit?: () => void;
  /** ⌘/Ctrl + S. */
  onSave?: () => void;
  className?: string;
}

/**
 * A Markdown text with a toolbar for what the app can show (bold, headings, lists, boxes,
 * tables, images), a live preview drawn by the publishing code, and its problems listed.
 * Images can be pasted or dropped straight into the text.
 */
export function MarkdownEditor({
  value,
  onChange,
  dir,
  label,
  id,
  placeholder,
  rows = 6,
  autoFocus,
  invalid,
  layout = "tabs",
  onSubmit,
  onSave,
  className,
}: MarkdownEditorProps) {
  const ownId = useId();
  const inputId = id ?? ownId;
  const textarea = useRef<HTMLTextAreaElement>(null);
  // Opening an editor puts the cursor after the text, ready to go on writing.
  useEffect(() => {
    const el = textarea.current;
    if (!autoFocus || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [autoFocus]);
  const { courseId, images, imageSource, noteImages } = useEditor();
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [picking, setPicking] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const deferred = useDeferredValue(value);
  const preview = useMemo(() => previewMarkdown(deferred, dir, images), [deferred, dir, images]);

  /** The text as it is now: the field itself, which may be ahead of the last render (typing during an upload). */
  const current = () => textarea.current?.value ?? value;

  /** Applies an edit so the browser's own undo still works; falls back to setting the value. */
  function apply(edit: Edit) {
    const el = textarea.current;
    if (!el) return;
    const text = el.value;
    const next = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
    el.focus();
    el.setSelectionRange(edit.from, edit.to);
    let done = false;
    try {
      done = document.execCommand("insertText", false, edit.insert) && el.value === next;
    } catch {
      done = false;
    }
    const [a, b] = [edit.from + edit.select[0], edit.from + edit.select[1]];
    if (done) el.setSelectionRange(a, b);
    else {
      onChange(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(a, b);
      });
    }
  }

  const selection = () => {
    const el = textarea.current;
    const length = current().length;
    return el ? { start: Math.min(el.selectionStart, length), end: Math.min(el.selectionEnd, length) } : { start: length, end: length };
  };

  /** `**text**`: wraps the selection, or takes the marks off if it already has them. */
  function wrap(mark: string, empty: string) {
    const value = current();
    const { start, end } = selection();
    const selected = value.slice(start, end);
    const m = mark.length;
    if (start >= m && value.slice(start - m, start) === mark && value.slice(end, end + m) === mark) {
      apply({ from: start - m, to: end + m, insert: selected, select: [0, selected.length] });
      return;
    }
    const inner = selected || empty;
    apply({ from: start, to: end, insert: mark + inner + mark, select: [m, m + inner.length] });
  }

  /** The whole lines the selection touches. */
  function lines() {
    const value = current();
    const { start, end } = selection();
    const from = value.lastIndexOf("\n", start - 1) + 1;
    const stop = value.indexOf("\n", end);
    const to = stop < 0 ? value.length : stop;
    return { from, to, text: value.slice(from, to) };
  }

  /** Adds a prefix to every selected line, or takes it off if they all have it. */
  function prefixLines(prefix: (i: number) => string, pattern: RegExp) {
    const { from, to, text } = lines();
    const list = text.split("\n");
    const all = list.every((l) => pattern.test(l));
    const out = list.map((l, i) => (all ? l.replace(pattern, "") : prefix(i) + l.replace(pattern, ""))).join("\n");
    apply({ from, to, insert: out, select: [out.length, out.length] });
  }

  /** Puts a block on lines of its own, with a blank line before and after. */
  function block(text: string, select: [number, number]) {
    const value = current();
    const { start, end } = selection();
    const before = value.slice(0, start);
    const after = value.slice(end);
    const lead = before === "" ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const tail = after === "" || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
    apply({ from: start, to: end, insert: lead + text + tail, select: [lead.length + select[0], lead.length + select[1]] });
  }

  function callout(word: string) {
    const value = current();
    const { start, end } = selection();
    const selected = value.slice(start, end).trim();
    const title = "عنوان";
    if (selected) {
      const body = selected
        .split("\n")
        .map((l) => `> ${l}`)
        .join("\n");
      const text = `> [!${word}] ${title}\n${body}`;
      const at = `> [!${word}] `.length;
      block(text, [at, at + title.length]);
    } else {
      const text = `> [!${word}] ${title}\n> متن`;
      const at = `> [!${word}] `.length;
      block(text, [at, at + title.length]);
    }
  }

  function link() {
    const value = current();
    const { start, end } = selection();
    const selected = value.slice(start, end) || "متن پیوند";
    const insert = `[${selected}](https://)`;
    apply({ from: start, to: end, insert, select: [selected.length + 3, insert.length - 1] });
  }

  function insertImages(keys: string[], alt = "") {
    const text = keys.map((k) => `![${alt}](${encodeURI(relativePath(dir, k))})`).join("\n\n");
    // The caption is selected first, so typing names the picture.
    block(text, [2, 2 + alt.length]);
  }

  async function upload(files: File[]) {
    if (!files.length) return;
    setUploading("در حال آماده‌سازی…");
    const stored = await sendImages(courseId, files, { dir }, (done, total) =>
      setUploading(total > 1 ? `در حال فرستادن ${faNumber(Math.min(done + 1, total))} از ${faNumber(total)}…` : "در حال فرستادن عکس…"),
    );
    setUploading(null);
    if (!stored.length) return;
    noteImages(stored.map((image) => ({ key: image.key, image })));
    insertImages(stored.map((i) => i.key));
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;
    const key = e.key.toLowerCase();
    if (key === "enter" && onSubmit) {
      e.preventDefault();
      onSubmit();
    } else if (key === "s" && onSave) {
      e.preventDefault();
      onSave();
    } else if (key === "b") {
      e.preventDefault();
      wrap("**", "پررنگ");
    } else if (key === "i") {
      e.preventDefault();
      wrap("*", "کج");
    } else if (key === "k") {
      e.preventDefault();
      link();
    }
  }

  const split = layout === "split";
  const tool = "text-muted-foreground hover:text-foreground";

  return (
    <div className={cn("group/editor min-w-0 space-y-2", className)}>
      <div
        className={cn(
          "overflow-hidden rounded-lg border bg-background shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
          invalid && "border-destructive ring-3 ring-destructive/20",
        )}
      >
        <div className="flex flex-wrap items-center gap-0.5 border-b bg-muted/40 px-1.5 py-1" role="toolbar" aria-label={`ابزار ${label}`}>
          <Button type="button" variant="ghost" size="icon-sm" className={tool} title="پررنگ (⌘B)" aria-label="پررنگ" onClick={() => wrap("**", "پررنگ")} disabled={mode === "preview"}>
            <BoldIcon />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" className={tool} title="کج (⌘I)" aria-label="کج" onClick={() => wrap("*", "کج")} disabled={mode === "preview"}>
            <ItalicIcon />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" className={tool} title="تیتر" aria-label="تیتر" onClick={() => prefixLines(() => "## ", /^#{1,6} /)} disabled={mode === "preview"}>
            <Heading2Icon />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" className={tool} title="فهرست" aria-label="فهرست" onClick={() => prefixLines(() => "- ", /^[-*+] /)} disabled={mode === "preview"}>
            <ListIcon />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={tool}
            title="فهرست شماره‌دار"
            aria-label="فهرست شماره‌دار"
            onClick={() => prefixLines((i) => `${i + 1}. `, /^\d+[.)] /)}
            disabled={mode === "preview"}
          >
            <ListOrderedIcon />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button type="button" variant="ghost" size="sm" className={cn(tool, "gap-1 px-2")} title="کادر" disabled={mode === "preview"} />}
            >
              <MessageSquareQuoteIcon />
              <span className="text-xs">کادر</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              {CALLOUTS.map((c) => (
                <DropdownMenuItem key={c.word} onClick={() => callout(c.word)}>
                  <span className="font-medium">{c.label}</span>
                  <span className="ms-auto text-xs text-muted-foreground">{c.hint}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={tool}
            title="جدول"
            aria-label="جدول"
            onClick={() => block("| ستون ۱ | ستون ۲ |\n| --- | --- |\n| | |", [2, 9])}
            disabled={mode === "preview"}
          >
            <TableIcon />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" className={tool} title="پیوند (⌘K)" aria-label="پیوند" onClick={link} disabled={mode === "preview"}>
            <LinkIcon />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn(tool, "gap-1 px-2")}
            title="عکس"
            onClick={() => setPicking(true)}
            disabled={mode === "preview" || uploading !== null}
          >
            {uploading ? <Spinner /> : <ImagePlusIcon />}
            <span className="text-xs">عکس</span>
          </Button>
          <div className={cn("ms-auto flex items-center gap-0.5", split && "@4xl/main:hidden")}>
            <Button
              type="button"
              variant={mode === "write" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => setMode("write")}
              aria-pressed={mode === "write"}
            >
              <PencilIcon />
              نوشتن
            </Button>
            <Button
              type="button"
              variant={mode === "preview" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => setMode("preview")}
              aria-pressed={mode === "preview"}
            >
              <EyeIcon />
              پیش‌نمایش
            </Button>
          </div>
        </div>

        <div className={cn(split && "@4xl/main:grid @4xl/main:grid-cols-2")}>
          <div className={cn(mode === "preview" && "hidden", split && "@4xl/main:block")}>
            <label htmlFor={inputId} className="sr-only">
              {label}
            </label>
            <textarea
              ref={textarea}
              id={inputId}
              dir="auto"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={onKeyDown}
              onPaste={(e) => {
                const files = imageFiles(e.clipboardData?.files);
                if (files.length) {
                  e.preventDefault();
                  void upload(files);
                }
              }}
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
              rows={rows}
              placeholder={placeholder}
              aria-invalid={invalid || undefined}
              spellCheck={false}
              className={cn(
                "block w-full resize-y bg-transparent px-3 py-2.5 text-[0.95rem] leading-7 outline-none placeholder:text-muted-foreground",
                split && "@4xl/main:min-h-[32rem] @4xl/main:resize-none @4xl/main:border-e",
              )}
            />
          </div>
          <div
            className={cn(
              "min-h-24 overflow-auto px-4 py-3",
              mode === "write" && "hidden",
              split && "@4xl/main:block @4xl/main:max-h-[44rem] @4xl/main:bg-muted/20",
            )}
            aria-label={`پیش‌نمایش ${label}`}
          >
            {preview.blocks.length ? (
              <RichText value={preview.blocks} imageSource={imageSource} className="text-[0.95rem]" />
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">پیش‌نمایش اینجا دیده می‌شود.</p>
            )}
          </div>
        </div>
        {uploading && (
          <p className="flex items-center gap-2 border-t bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground" role="status">
            <Spinner className="size-3" />
            {uploading}
          </p>
        )}
      </div>

      {preview.problems.length > 0 && (
        <ul className="space-y-1 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning" aria-live="polite">
          {preview.problems.map((p) => (
            <li key={p} className="flex items-start gap-1.5">
              <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      )}

      <ImagePicker
        open={picking}
        onOpenChange={setPicking}
        dir={dir}
        onPick={(keys) => {
          setPicking(false);
          // After the dialog has handed focus back to the text.
          requestAnimationFrame(() => insertImages(keys));
        }}
      />
    </div>
  );
}
