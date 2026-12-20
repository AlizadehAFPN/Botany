"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { ActionResult } from "@/lib/action-result";

/**
 * Asks for one name (a group's title), runs the action, and closes when the server agrees.
 * Mount it when it opens, so it starts from `initial` each time.
 */
export function TitleDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  initial = "",
  confirm,
  placeholder,
  action,
  success,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  label: string;
  initial?: string;
  confirm: string;
  placeholder?: string;
  action: (value: string) => Promise<ActionResult<unknown>>;
  success?: string;
}) {
  const [value, setValue] = useState(initial);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    start(async () => {
      const result = await action(value.trim());
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (success) toast.success(success);
      onOpenChange(false);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !pending && onOpenChange(next)}
    >
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="title-dialog-input">{label}</FieldLabel>
            <Input id="title-dialog-input" value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} autoFocus required maxLength={300} />
          </Field>
          <DialogFooter>
            <Button type="submit" disabled={pending || !value.trim()}>
              {pending && <Spinner />}
              {confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
