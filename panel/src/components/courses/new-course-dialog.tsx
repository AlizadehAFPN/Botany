"use client";

import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { createCourse } from "@/lib/actions";

import { ColorPicker, KindPicker } from "./course-fields";

const ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;

export function NewCourseDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [id, setId] = useState("");
  const [kind, setKind] = useState<"course" | "book">("course");
  const [color, setColor] = useState("#4F7A3A");
  const idValid = ID_RE.test(id);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !idValid) return;
    start(async () => {
      const result = await createCourse({ id, title, kind, color });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("درس ساخته شد. حالا سرفصل‌هایش را بنویس.");
      setOpen(false);
      router.push(`/courses/${result.value.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon />
        درس تازه
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>درس تازه</DialogTitle>
            <DialogDescription>یک پیش‌نویس ساخته می‌شود؛ تا منتشرش نکنی، روی گوشی‌ها دیده نمی‌شود.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="course-title">عنوان</FieldLabel>
              <Input id="course-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً ژنتیک" autoFocus required maxLength={300} />
            </Field>
            <Field data-invalid={id !== "" && !idValid}>
              <FieldLabel htmlFor="course-id">شناسه</FieldLabel>
              <Input
                id="course-id"
                dir="ltr"
                value={id}
                onChange={(e) => setId(e.target.value.toLowerCase().replace(/[\s_]+/g, "-").replace(/[^a-z0-9-]/g, ""))}
                placeholder="genetics"
                aria-invalid={id !== "" && !idValid}
                required
                maxLength={64}
                className="font-mono"
              />
              <FieldDescription>حروف کوچک انگلیسی، عدد و خط تیره. بعداً عوض نمی‌شود؛ پیشرفت افراد به آن وصل است.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel>نوع</FieldLabel>
              <KindPicker value={kind} onChange={setKind} />
            </Field>
            <Field>
              <FieldLabel>رنگ</FieldLabel>
              <ColorPicker value={color} onChange={setColor} />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="submit" disabled={pending || !title.trim() || !idValid}>
              {pending && <Spinner />}
              ساختن
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
