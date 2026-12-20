"use client";

import { BookIcon, GraduationCapIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/** Colours that sit well with the app's forest: the existing courses' and a few more. */
export const COURSE_COLORS = ["#4F7A3A", "#2F6690", "#8A5A3B", "#7A4E9E", "#A8553A", "#2A7F7A", "#96690A", "#B04A6A"];

export function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const custom = !COURSE_COLORS.includes(value.toUpperCase()) && !COURSE_COLORS.includes(value);
  return (
    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="رنگ">
      {COURSE_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value.toLowerCase() === c.toLowerCase()}
          aria-label={c}
          onClick={() => onChange(c)}
          className={cn(
            "size-7 rounded-lg ring-offset-2 ring-offset-background transition outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value.toLowerCase() === c.toLowerCase() && "ring-2 ring-foreground",
          )}
          style={{ background: c }}
        />
      ))}
      <label
        className={cn(
          "relative flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2 text-xs text-muted-foreground",
          custom && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
        )}
      >
        <span className="size-3.5 rounded" style={{ background: value }} />
        دلخواه
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  );
}

const KINDS = [
  { value: "course" as const, label: "درس", hint: "یادداشت‌ها و جزوهٔ خودت", icon: GraduationCapIcon },
  { value: "book" as const, label: "کتاب", hint: "بر اساس یک کتاب درسی", icon: BookIcon },
];

export function KindPicker({ value, onChange }: { value: "course" | "book"; onChange: (kind: "course" | "book") => void }) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="نوع">
      {KINDS.map(({ value: v, label, hint, icon: Icon }) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "flex items-start gap-2.5 rounded-lg border p-3 text-start transition outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring",
            value === v && "border-primary bg-primary-soft/60 hover:bg-primary-soft/60",
          )}
        >
          <Icon className={cn("mt-0.5 size-4 shrink-0", value === v ? "text-primary" : "text-muted-foreground")} />
          <span>
            <span className="block text-sm font-medium">{label}</span>
            <span className="block text-xs text-muted-foreground">{hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
