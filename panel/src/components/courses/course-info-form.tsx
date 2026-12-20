"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { updateCourse } from "@/lib/actions";

import { ColorPicker, KindPicker } from "./course-fields";

interface Values {
  title: string;
  subtitle: string;
  kind: "course" | "book";
  source: string;
  color: string;
  description: string;
}

/** The course's own details, as the app's course list and course page show them. */
export function CourseInfoForm({ courseId, initial }: { courseId: string; initial: Values }) {
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [pending, start] = useTransition();
  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((v) => ({ ...v, [key]: value }));
  const dirty = (Object.keys(values) as (keyof Values)[]).some((k) => values[k] !== saved[k]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!values.title.trim()) return;
    start(async () => {
      const result = await updateCourse(courseId, values);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSaved(values);
      toast.success("ذخیره شد. با انتشار بعدی به گوشی‌ها می‌رسد.");
    });
  }

  return (
    <form onSubmit={submit} className="rounded-xl bg-card p-5 ring-1 ring-foreground/10 md:p-6">
      <FieldGroup className="max-w-2xl">
        <div className="grid gap-5 @2xl/main:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="info-title">عنوان</FieldLabel>
            <Input id="info-title" value={values.title} onChange={(e) => set("title", e.target.value)} required maxLength={300} />
          </Field>
          <Field>
            <FieldLabel htmlFor="info-subtitle">زیرعنوان</FieldLabel>
            <Input id="info-subtitle" value={values.subtitle} onChange={(e) => set("subtitle", e.target.value)} maxLength={500} />
          </Field>
        </div>
        <Field>
          <FieldLabel>نوع</FieldLabel>
          <KindPicker value={values.kind} onChange={(kind) => set("kind", kind)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="info-source">منبع</FieldLabel>
          <Input id="info-source" value={values.source} onChange={(e) => set("source", e.target.value)} maxLength={500} placeholder="مثلاً کتاب زیست‌شناسی پایهٔ دهم" />
        </Field>
        <Field>
          <FieldLabel>رنگ</FieldLabel>
          <ColorPicker value={values.color} onChange={(color) => set("color", color)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="info-description">معرفی</FieldLabel>
          <Textarea id="info-description" value={values.description} onChange={(e) => set("description", e.target.value)} rows={6} className="min-h-32" />
          <FieldDescription>در صفحهٔ درس در اپ دیده می‌شود. می‌توانی از **پررنگ** و فهرست با خط تیره استفاده کنی.</FieldDescription>
        </Field>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={!dirty || pending || !values.title.trim()}>
            {pending && <Spinner />}
            ذخیره
          </Button>
          {dirty && (
            <Button type="button" variant="ghost" onClick={() => setValues(saved)} disabled={pending}>
              برگرداندن تغییرها
            </Button>
          )}
        </div>
      </FieldGroup>
    </form>
  );
}
