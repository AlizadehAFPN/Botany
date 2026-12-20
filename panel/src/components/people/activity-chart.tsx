"use client";

import { TableIcon, BarChart3Icon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { faNumber, faShortDate, faWeekday } from "@/lib/format";
import type { DayStat } from "@/lib/types";

/** Where day `i` sits, from the left, in percent: day 0 is at the right edge (right-to-left). */
const xOf = (i: number, count: number) => 100 - ((i + 0.5) / count) * 100;

/** A clean axis top: 1, 2 or 5 times a power of ten, with `ticks` steps. */
function niceScale(max: number, ticks = 4): { top: number; step: number } {
  if (max <= 0) return { top: ticks, step: 1 };
  const raw = max / ticks;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power;
  return { top: Math.ceil(max / step) * step, step };
}

/**
 * Reviews per day, one column a day, oldest at the start (the right, in Persian). Hover or
 * arrow keys show the day's figures; the table view lists every day without hovering.
 */
export function ActivityChart({ days, today }: { days: DayStat[]; today: number }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const [active, setActive] = useState<number | null>(null);
  const { top, step } = niceScale(Math.max(...days.map((d) => d.reviews)));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const total = days.reduce((sum, d) => sum + d.reviews, 0);
  const shown = active === null ? null : days[active];

  function onKeyDown(e: React.KeyboardEvent) {
    // In right-to-left order, ArrowLeft moves forward in time.
    const delta = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    setActive((i) => Math.min(days.length - 1, Math.max(0, (i ?? days.length) + delta)));
  }

  return (
    <figure className="m-0">
      <div className="mb-3 flex items-center justify-between gap-2">
        <figcaption className="text-sm text-muted-foreground">
          مرور در هر روز · {faNumber(total)} مرور در {faNumber(days.length)} روز گذشته
        </figcaption>
        <Button variant="ghost" size="sm" onClick={() => setView(view === "chart" ? "table" : "chart")} aria-pressed={view === "table"}>
          {view === "chart" ? <TableIcon /> : <BarChart3Icon />}
          {view === "chart" ? "جدول" : "نمودار"}
        </Button>
      </div>

      {view === "table" ? (
        <div className="max-h-72 overflow-y-auto rounded-lg border">
          <Table>
            <TableHeader className="sticky top-0 bg-card">
              <TableRow className="hover:bg-transparent">
                <TableHead className="ps-3">روز</TableHead>
                <TableHead className="text-center">مرور</TableHead>
                <TableHead className="text-center">کارت تازه</TableHead>
                <TableHead className="text-center">«دوباره»</TableHead>
                <TableHead className="pe-3 text-center">دقیقه</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...days].reverse().map((d) => (
                <TableRow key={d.date}>
                  <TableCell className="ps-3">
                    {faWeekday(d.date)} {faShortDate(d.date)}
                  </TableCell>
                  <TableCell className="text-center tabular-nums">{faNumber(d.reviews)}</TableCell>
                  <TableCell className="text-center tabular-nums">{faNumber(d.newCards)}</TableCell>
                  <TableCell className="text-center tabular-nums">{faNumber(d.again)}</TableCell>
                  <TableCell className="pe-3 text-center tabular-nums">{faNumber(d.minutes)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : total === 0 ? (
        <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">در ۳۰ روز گذشته مروری نبوده است.</p>
      ) : (
        <div className="flex gap-2 pt-3">
          {/* Value axis, on the start side. */}
          <div className="relative h-44 w-8 shrink-0 text-[11px] text-muted-foreground tabular-nums" aria-hidden>
            {ticks.map((t) => (
              <span key={t} className="absolute start-0 -translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
                {faNumber(t)}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div
              role="img"
              aria-label={`نمودار مرور روزانه: ${faNumber(total)} مرور در ${faNumber(days.length)} روز. با کلیدهای جهت، روزها را یکی‌یکی ببین.`}
              tabIndex={0}
              onKeyDown={onKeyDown}
              onBlur={() => setActive(null)}
              onPointerLeave={() => setActive(null)}
              className="relative h-44 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {ticks.map((t) => (
                <div key={t} className="absolute inset-x-0 h-px bg-border" style={{ bottom: `${(t / top) * 100}%` }} aria-hidden />
              ))}
              <div className="absolute inset-0 flex items-end">
                {days.map((d, i) => (
                  <div
                    key={d.date}
                    className="relative flex h-full flex-1 items-end justify-center px-px"
                    onPointerEnter={() => setActive(i)}
                    aria-hidden
                  >
                    {active === i && <div className="absolute inset-y-0 inset-x-0 rounded-sm bg-foreground/5" />}
                    {d.reviews > 0 && (
                      <div
                        className={`relative w-full max-w-6 rounded-t-[4px] bg-chart-1 transition-[filter] ${active !== null && active !== i ? "brightness-75 saturate-50" : ""}`}
                        style={{ height: `${(d.reviews / top) * 100}%`, minHeight: 2 }}
                      />
                    )}
                  </div>
                ))}
              </div>
              {shown && active !== null && (
                <div
                  className="pointer-events-none absolute bottom-full z-10 mb-2 w-max -translate-x-1/2 rounded-lg bg-popover px-3 py-2 text-xs shadow-md ring-1 ring-foreground/10"
                  style={{ left: `${Math.min(85, Math.max(15, xOf(active, days.length)))}%` }}
                  role="status"
                >
                  <div className="text-base font-bold tabular-nums">{faNumber(shown.reviews)} مرور</div>
                  <div className="text-muted-foreground">
                    {faWeekday(shown.date)} {faShortDate(shown.date)}
                    {shown.date === today && " · امروز"}
                  </div>
                  {shown.reviews > 0 && (
                    <div className="mt-1 text-muted-foreground">
                      {faNumber(shown.newCards)} کارت تازه · {faNumber(shown.again)} «دوباره» · {faNumber(shown.minutes)} دقیقه
                    </div>
                  )}
                </div>
              )}
            </div>
            {/* Time axis: a label every week, and today. */}
            <div className="relative mt-1.5 h-4 text-[11px] text-muted-foreground" aria-hidden>
              {days.map((d, i) =>
                (days.length - 1 - i) % 7 === 0 ? (
                  <span
                    key={d.date}
                    className="absolute -translate-x-1/2 whitespace-nowrap"
                    style={{ left: `${Math.min(94, Math.max(6, xOf(i, days.length)))}%` }}
                  >
                    {d.date === today ? "امروز" : faShortDate(d.date)}
                  </span>
                ) : null,
              )}
            </div>
          </div>
        </div>
      )}
    </figure>
  );
}
