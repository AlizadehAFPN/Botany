"use client";

import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { createChapter } from "@/lib/chapter-actions";
import type { Group } from "@/lib/parts";

const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const NEW_GROUP = "new";

/** A free id to start from: chapter-<n>, which the admin may change before saving. */
function suggestedId(taken: string[], count: number) {
  const used = new Set(taken);
  for (let n = count + 1; ; n++) if (!used.has(`chapter-${n}`)) return `chapter-${n}`;
}

/** Makes an empty chapter (in a group, when the course has groups) and opens it for writing. */
export function NewChapterDialog({ courseId, groups, taken, count }: { courseId: string; groups: Group[] | null; taken: string[]; count: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [section, setSection] = useState("");
  const [id, setId] = useState("");
  const [group, setGroup] = useState("");
  const [newGroup, setNewGroup] = useState("");
  const grouped = !!groups?.length;
  const idTaken = taken.includes(id);
  const idValid = ID_RE.test(id) && !idTaken;
  const groupValid = !grouped || (group === NEW_GROUP ? !!newGroup.trim() : group !== "");
  const items = [...(groups ?? []).map((g, i) => ({ value: String(i), label: g.title })), { value: NEW_GROUP, label: "گروه تازه…" }];

  function reset(next: boolean) {
    if (pending) return;
    if (next) {
      setTitle("");
      setSection("");
      setId(suggestedId(taken, count));
      setGroup(grouped ? String(groups!.length - 1) : "");
      setNewGroup("");
    }
    setOpen(next);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !idValid || !groupValid) return;
    start(async () => {
      const result = await createChapter(courseId, {
        localId: id,
        title,
        section,
        group: !grouped || group === NEW_GROUP ? null : Number(group),
        newGroup: group === NEW_GROUP ? newGroup : "",
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("سرفصل ساخته شد. حالا متنش را بنویس.");
      setOpen(false);
      router.push(`/courses/${encodeURIComponent(courseId)}/chapters/${encodeURIComponent(result.value.localId)}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogTrigger render={<Button />}>
        <PlusIcon />
        سرفصل تازه
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>سرفصل تازه</DialogTitle>
            <DialogDescription>تا درس را منتشر نکنی، روی گوشی‌ها دیده نمی‌شود.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="chapter-new-title">عنوان</FieldLabel>
              <Input id="chapter-new-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً بافت‌های گیاهی" autoFocus required maxLength={300} />
            </Field>
            <Field>
              <FieldLabel htmlFor="chapter-new-section">شمارهٔ بخش در کتاب (اختیاری)</FieldLabel>
              <Input id="chapter-new-section" value={section} onChange={(e) => setSection(e.target.value)} placeholder="مثلاً ۳-۱" maxLength={100} />
            </Field>
            {grouped && (
              <Field>
                <FieldLabel>گروه</FieldLabel>
                <Select items={items} value={group} onValueChange={(v) => setGroup(String(v ?? ""))}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="یک گروه انتخاب کن" />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {group === NEW_GROUP && (
                  <Input value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="نام گروه تازه" aria-label="نام گروه تازه" required maxLength={300} />
                )}
                <FieldDescription>سرفصل آخر این گروه می‌آید؛ بعداً می‌شود جابه‌جایش کرد.</FieldDescription>
              </Field>
            )}
            <Field data-invalid={id !== "" && !idValid}>
              <FieldLabel htmlFor="chapter-new-id">شناسه</FieldLabel>
              <Input
                id="chapter-new-id"
                dir="ltr"
                value={id}
                onChange={(e) => setId(e.target.value.toLowerCase().replace(/[\s_]+/g, "-").replace(/[^a-z0-9-]/g, ""))}
                aria-invalid={id !== "" && !idValid}
                required
                maxLength={64}
                className="font-mono"
              />
              <FieldDescription>
                {idTaken ? "این شناسه را سرفصل دیگری دارد." : "حروف کوچک انگلیسی، عدد و خط تیره. بعداً عوض نمی‌شود؛ پیشرفت افراد به آن وصل است."}
              </FieldDescription>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="submit" disabled={pending || !title.trim() || !idValid || !groupValid}>
              {pending && <Spinner />}
              ساختن و نوشتن
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
