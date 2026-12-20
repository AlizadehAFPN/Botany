"use client";

import type { DraftFigure, DraftImage } from "@core/draft";
import { MinusIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import Image from "next/image";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { faNumber } from "@/lib/format";
import { deleteFigure, saveFigure } from "@/lib/image-actions";
import { cn } from "@/lib/utils";

import { useEditor } from "../editor/editor-context";

interface Label {
  /** Stays while the number itself is edited. */
  id: number;
  n: number;
  x: number;
  y: number;
  name: string;
}

const ZOOMS = [1, 1.5, 2, 3];

/**
 * Marks the numbers printed on a numbered figure: a click on a number puts a circle there,
 * its name goes beside it. In the app, tapping a number shows its name. Circles can be dragged;
 * positions are kept in the image's own pixels, so they fit on every screen.
 */
export function FigureEditor({
  image,
  figure,
  chapterId,
  onClose,
}: {
  image: DraftImage;
  figure: DraftFigure | undefined;
  chapterId: string;
  onClose: () => void;
}) {
  const { courseId, imageSource } = useEditor();
  const svg = useRef<SVGSVGElement>(null);
  const names = useRef(new Map<number, HTMLInputElement>());
  const fits = !figure || (figure.width === image.width && figure.height === image.height);
  const saved = (fits ? (figure?.labels ?? []) : []).toSorted((a, b) => a.n - b.n).map((l, i) => ({ id: i + 1, ...l }));
  const [labels, setLabels] = useState<Label[]>(saved);
  const nextId = useRef(saved.length + 1);
  const [radius, setRadius] = useState(() => (figure && fits ? figure.radius : Math.max(8, Math.round(Math.min(image.width, image.height) / 40))));
  const [selected, setSelected] = useState<number | null>(null);
  const [zoom, setZoom] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const [saving, startSave] = useTransition();
  const [removing, startRemove] = useTransition();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const busy = saving || removing;
  const plain = (list: Label[]) => list.map(({ n, x, y, name }) => ({ n, x, y, name }));
  const dirty = JSON.stringify({ labels: plain(labels), radius }) !== JSON.stringify({ labels: plain(saved), radius: figure && fits ? figure.radius : radius });
  const src = imageSource(image.key);
  const stroke = Math.max(1.5, Math.max(image.width, image.height) / 500);

  /** The pointer's place in image pixels. */
  function point(e: React.PointerEvent | React.MouseEvent) {
    const el = svg.current;
    const matrix = el?.getScreenCTM();
    if (!el || !matrix) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return { x: Math.round(Math.min(image.width, Math.max(0, p.x))), y: Math.round(Math.min(image.height, Math.max(0, p.y))) };
  }

  function add(e: React.MouseEvent) {
    if (drag !== null) return;
    const p = point(e);
    if (!p) return;
    const n = labels.reduce((max, l) => Math.max(max, l.n), 0) + 1;
    const id = nextId.current++;
    setLabels((list) => [...list, { id, n, ...p, name: "" }]);
    setSelected(id);
    requestAnimationFrame(() => names.current.get(id)?.focus());
  }

  const update = (id: number, change: Partial<Label>) => setLabels((list) => list.map((l) => (l.id === id ? { ...l, ...change } : l)));
  const remove = (id: number) => {
    setLabels((list) => list.filter((l) => l.id !== id));
    if (selected === id) setSelected(null);
  };

  const duplicates = new Set(labels.filter((l, i) => labels.findIndex((m) => m.n === l.n) !== i).map((l) => l.n));
  const problem = !labels.length
    ? "دست‌کم یک شماره را روی عکس مشخص کن."
    : duplicates.size
      ? `شمارهٔ ${faNumber([...duplicates][0])} دو بار آمده است.`
      : labels.some((l) => !l.name.trim())
        ? "نام همهٔ شماره‌ها را بنویس."
        : null;

  function save() {
    if (problem || busy) return;
    startSave(async () => {
      const result = await saveFigure(courseId, { imageKey: image.key, chapterId, radius, labels: plain(labels).map((l) => ({ ...l, name: l.name.trim() })) });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("شماره‌ها ذخیره شد.");
      onClose();
    });
  }

  function removeAll() {
    startRemove(async () => {
      const result = await deleteFigure(courseId, image.key);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("شماره‌گذاری این عکس برداشته شد.");
      onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && (!dirty || window.confirm("شماره‌هایی که ذخیره نکرده‌ای از بین می‌روند. می‌بندی؟")) && onClose()}>
      <DialogContent className="flex h-[92vh] max-w-[min(96vw,80rem)] flex-col gap-4 sm:max-w-[min(96vw,80rem)]">
        <DialogHeader>
          <DialogTitle>شماره‌های شکل</DialogTitle>
          <DialogDescription>
            روی هر شماره‌ای که در عکس چاپ شده بزن تا دایره‌اش ساخته شود، بعد نامش را بنویس. دایره‌ها را می‌شود کشید. در اپ، با زدن روی هر شماره نامش دیده می‌شود.
          </DialogDescription>
        </DialogHeader>
        {!fits && (
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
            این عکس عوض شده و اندازه‌اش با شماره‌گذاری قبلی جور نیست؛ شماره‌ها را دوباره بگذار.
          </p>
        )}

        <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="relative min-h-0 overflow-auto rounded-lg bg-muted ring-1 ring-foreground/10">
            <div className="relative mx-auto" style={{ width: `${ZOOMS[zoom] * 100}%` }}>
              {src && <Image src={src} alt="" width={image.width} height={image.height} unoptimized className="block h-auto w-full select-none" draggable={false} />}
              <svg
                ref={svg}
                viewBox={`0 0 ${image.width} ${image.height}`}
                className="absolute inset-0 size-full cursor-crosshair touch-none"
                onClick={add}
                onPointerMove={(e) => {
                  if (drag === null) return;
                  const p = point(e);
                  if (p) update(drag, p);
                }}
                onPointerUp={() => requestAnimationFrame(() => setDrag(null))}
                role="application"
                aria-label="عکس؛ برای گذاشتن شماره کلیک کن"
              >
                {labels.map((l) => {
                  const active = selected === l.id;
                  return (
                    <g
                      key={l.id}
                      className="cursor-grab"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        (e.target as Element).setPointerCapture?.(e.pointerId);
                        setSelected(l.id);
                        setDrag(l.id);
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <circle
                        cx={l.x}
                        cy={l.y}
                        r={radius}
                        className={active ? "fill-primary/35 stroke-primary" : "fill-primary/15 stroke-primary/80"}
                        strokeWidth={active ? stroke * 2 : stroke}
                      />
                      <text
                        x={l.x}
                        y={l.y - radius - stroke * 2}
                        textAnchor="middle"
                        className="fill-primary font-bold"
                        style={{ fontSize: Math.max(10, radius * 0.9), paintOrder: "stroke", stroke: "var(--background)", strokeWidth: stroke * 2 }}
                      >
                        {l.n}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <div className="sticky bottom-2 ms-2 inline-flex items-center gap-1 rounded-lg bg-background/90 p-1 shadow-sm ring-1 ring-foreground/10 backdrop-blur">
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} aria-label="کوچک‌تر">
                <MinusIcon />
              </Button>
              <span className="w-10 text-center text-xs tabular-nums">{faNumber(ZOOMS[zoom] * 100)}٪</span>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} aria-label="بزرگ‌تر">
                <PlusIcon />
              </Button>
            </div>
          </div>

          <div className="flex min-h-0 flex-col gap-3">
            <label className="space-y-1.5 text-sm">
              <span className="flex items-center justify-between">
                اندازهٔ دایره (جای زدن انگشت)
                <span className="text-xs text-muted-foreground tabular-nums">{faNumber(radius)} پیکسل</span>
              </span>
              <input
                type="range"
                min={4}
                max={Math.max(40, Math.round(Math.min(image.width, image.height) / 8))}
                value={radius}
                onChange={(e) => setRadius(Number(e.target.value))}
                className="w-full accent-primary"
              />
            </label>
            <ol className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pe-1">
              {/* In the order they were made, so a row never jumps while its number is typed. */}
              {labels.map((l) => (
                <li
                  key={l.id}
                  className={cn("flex items-center gap-1.5 rounded-lg p-1", selected === l.id && "bg-primary-soft")}
                  onFocusCapture={() => setSelected(l.id)}
                >
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={l.n}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (Number.isInteger(n) && n >= 1 && n <= 999) update(l.id, { n });
                    }}
                    aria-label="شماره"
                    className={cn(
                      "h-8 w-14 rounded-md border bg-background px-1 text-center text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                      duplicates.has(l.n) && "border-destructive",
                    )}
                  />
                  <input
                    ref={(el) => {
                      if (el) names.current.set(l.id, el);
                      else names.current.delete(l.id);
                    }}
                    dir="auto"
                    value={l.name}
                    onChange={(e) => update(l.id, { name: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    placeholder="نام این بخش"
                    aria-label={`نام شمارهٔ ${faNumber(l.n)}`}
                    className={cn(
                      "h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                      !l.name.trim() && "border-warning",
                    )}
                  />
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => remove(l.id)} aria-label={`برداشتن شمارهٔ ${faNumber(l.n)}`}>
                    <XIcon />
                  </Button>
                </li>
              ))}
              {labels.length === 0 && <li className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">روی اولین شمارهٔ عکس کلیک کن.</li>}
            </ol>
          </div>
        </div>

        <DialogFooter className="items-center gap-2 sm:justify-start">
          <Button onClick={save} disabled={!!problem || busy || (!dirty && fits && !!figure)}>
            {saving && <Spinner />}
            ذخیره
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            انصراف
          </Button>
          {problem && labels.length > 0 && <span className="text-sm text-warning">{problem}</span>}
          {figure && (
            <Button variant="ghost" className="text-destructive sm:ms-auto" onClick={() => (confirmRemove ? removeAll() : setConfirmRemove(true))} disabled={busy}>
              {removing ? <Spinner /> : <Trash2Icon />}
              {confirmRemove ? "مطمئنی؟ برداشتن همهٔ شماره‌ها" : "برداشتن شماره‌گذاری"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
