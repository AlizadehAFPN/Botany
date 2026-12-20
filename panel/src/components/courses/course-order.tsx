"use client";

import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { moveCourse } from "@/lib/actions";

/** Up and down in the library order. */
export function CourseOrder({ id, title, first, last }: { id: string; title: string; first: boolean; last: boolean }) {
  const [pending, start] = useTransition();
  const move = (direction: -1 | 1) =>
    start(async () => {
      const result = await moveCourse(id, direction);
      if (!result.ok) toast.error(result.error);
    });
  return (
    <div className="flex justify-end gap-0.5">
      <Button variant="ghost" size="icon-sm" disabled={first || pending} onClick={() => move(-1)} aria-label={`بالا بردن «${title}»`}>
        <ArrowUpIcon />
      </Button>
      <Button variant="ghost" size="icon-sm" disabled={last || pending} onClick={() => move(1)} aria-label={`پایین بردن «${title}»`}>
        <ArrowDownIcon />
      </Button>
    </div>
  );
}
