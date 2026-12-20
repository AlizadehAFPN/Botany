import type { RichText as RichTextValue } from "@core/types";
import {
  AwardIcon,
  CheckIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleMinusIcon,
  CircleXIcon,
  ClockIcon,
  ListChecksIcon,
  TargetIcon,
  XIcon,
} from "lucide-react";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import { RichText } from "@/components/rich-text";
import { StatCard, StatCardsSkeleton } from "@/components/stat-card";
import { Skeleton } from "@/components/ui/skeleton";
import { faDateTime, faNumber, faPercent, personName } from "@/lib/format";
import { ApiError, api } from "@/lib/server/api";
import { requireAdmin } from "@/lib/server/session";
import type { ExamAnswer, Outcome } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata = { title: "آزمون" };

/** The app's QuizItem (src/features/quiz/types.ts): a snapshot stored with the exam. */
type QuizItem = { sourceId: string; prompt: RichTextValue; explanation: RichTextValue } & (
  | { kind: "choice"; options: RichTextValue[]; correct: number[] }
  | { kind: "truefalse"; answer: boolean }
  | { kind: "open"; answer: RichTextValue; key?: RichTextValue[] }
);

type QuizResponse =
  | { kind: "choice"; selected: number[] }
  | { kind: "truefalse"; value: boolean }
  | { kind: "open"; selfGrade: "correct" | "partial" | "wrong"; ticks?: number[] };

/** A score (0..1) as a grade out of 20, to the nearest quarter, as the app shows it. */
const outOf20 = (ratio: number) => Math.round(Math.min(1, Math.max(0, ratio)) * 80) / 4;
const quarters = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 });

const OUTCOME: Record<Outcome, { label: string; icon: typeof CircleCheckIcon; tone: string }> = {
  correct: { label: "درست", icon: CircleCheckIcon, tone: "bg-success-soft text-success" },
  partial: { label: "نیمه‌درست", icon: CircleMinusIcon, tone: "bg-warning-soft text-warning" },
  wrong: { label: "نادرست", icon: CircleXIcon, tone: "bg-danger-soft text-destructive" },
  skipped: { label: "بی‌پاسخ", icon: CircleDashedIcon, tone: "bg-muted text-muted-foreground" },
};

export default function ExamPage({ params }: PageProps<"/people/[accountId]/exams/[examId]">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-14 w-72 rounded-xl" />
          <StatCardsSkeleton />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      }
    >
      <Exam params={params} />
    </Suspense>
  );
}

function parseResponse(answer: ExamAnswer | undefined): QuizResponse | null {
  if (!answer?.response) return null;
  try {
    return JSON.parse(answer.response) as QuizResponse;
  } catch {
    return null;
  }
}

async function Exam({ params }: { params: PageProps<"/people/[accountId]/exams/[examId]">["params"] }) {
  const { accountId, examId } = await params;
  await requireAdmin();
  const [account, exam] = await Promise.all([
    api.accounts().then((list) => list.find((a) => a.id === accountId)),
    api.exam(accountId, decodeURIComponent(examId)).catch((e) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }),
  ]);
  if (!account) notFound();
  const items = exam.items as QuizItem[];
  const answers = new Map(exam.answers.map((a) => [a.position, a]));
  const minutes = Math.max(1, Math.round((exam.finishedAt - exam.startedAt) / 60_000));
  const counts = { correct: 0, partial: 0, wrong: 0, skipped: 0 };
  items.forEach((_, i) => counts[answers.get(i)?.outcome ?? "skipped"]++);

  return (
    <>
      <PageHeader
        trail={[
          { href: "/people", label: "افراد" },
          { href: `/people/${account.id}`, label: personName(account) },
        ]}
        title={exam.title}
        description={`${faDateTime(exam.finishedAt)} · ${exam.config.focus === "weak" ? "سوال‌های ضعیف‌تر" : "سوال‌های تصادفی"} · بازخورد ${
          exam.config.feedback === "immediate" ? "بعد از هر سوال" : "در پایان"
        }`}
      />
      <div className="space-y-6">
        <div className="grid gap-4 @lg/main:grid-cols-2 @4xl/main:grid-cols-4">
          <StatCard
            icon={AwardIcon}
            label="نمره"
            value={exam.score === null ? "—" : `${quarters.format(outOf20(exam.score))} از ۲۰`}
            hint={exam.score === null ? "نیمه‌درست نیم امتیاز دارد" : `${faPercent(exam.score)} · سوال با کلید: به اندازهٔ نکته‌ها`}
          />
          <StatCard icon={TargetIcon} label="درست" value={`${faNumber(counts.correct)} از ${faNumber(items.length)}`} hint={`${faNumber(counts.partial)} نیمه‌درست`} tone="blue" />
          <StatCard icon={ListChecksIcon} label="نادرست و بی‌پاسخ" value={faNumber(counts.wrong + counts.skipped)} hint={`${faNumber(counts.skipped)} بی‌پاسخ`} tone="clay" />
          <StatCard
            icon={ClockIcon}
            label="زمان"
            value={`${faNumber(minutes)} دقیقه`}
            hint={exam.config.timeLimit ? `محدودیت ${faNumber(exam.config.timeLimit)} دقیقه` : "بدون محدودیت زمان"}
            tone="gold"
          />
        </div>

        <ol className="space-y-4">
          {items.map((item, i) => {
            const answer = answers.get(i);
            const outcome = OUTCOME[answer?.outcome ?? "skipped"];
            const response = parseResponse(answer);
            const Icon = outcome.icon;
            return (
              <li key={i} className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-muted-foreground">سوال {faNumber(i + 1)}</span>
                  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium", outcome.tone)}>
                    <Icon className="size-3.5" />
                    {outcome.label}
                  </span>
                </div>
                <RichText value={item.prompt} className="font-medium" />
                <div className="mt-4">
                  <ItemAnswer item={item} response={response} />
                </div>
                {item.explanation?.length > 0 && (
                  <details className="group mt-4 rounded-lg bg-muted/60 px-3 py-2 text-sm">
                    <summary className="cursor-pointer text-muted-foreground select-none">توضیح</summary>
                    <RichText value={item.explanation} className="mt-2" />
                  </details>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}

function ItemAnswer({ item, response }: { item: QuizItem; response: QuizResponse | null }) {
  if (item.kind === "choice") {
    const selected = response?.kind === "choice" ? response.selected : [];
    return (
      <ul className="grid gap-2">
        {item.options.map((option, i) => {
          const correct = item.correct.includes(i);
          const chosen = selected.includes(i);
          return (
            <li
              key={i}
              className={cn(
                "flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm",
                correct && "border-success/50 bg-success-soft",
                chosen && !correct && "border-destructive/50 bg-danger-soft",
              )}
            >
              <span className="flex size-4 shrink-0 items-center justify-center">
                {correct ? <CheckIcon className="size-4 text-success" /> : chosen ? <XIcon className="size-4 text-destructive" /> : null}
              </span>
              <RichText value={option} className="min-w-0 flex-1 leading-6" />
              {chosen && <span className="shrink-0 text-xs text-muted-foreground">انتخاب او</span>}
              {correct && !chosen && <span className="shrink-0 text-xs text-success">پاسخ درست</span>}
            </li>
          );
        })}
      </ul>
    );
  }
  if (item.kind === "truefalse") {
    const given = response?.kind === "truefalse" ? response.value : null;
    const word = (v: boolean) => (v ? "درست" : "نادرست");
    return (
      <p className="text-sm">
        پاسخ درست: <strong>{word(item.answer)}</strong>
        <span className="text-muted-foreground"> · پاسخ او: </span>
        <strong>{given === null ? "بی‌پاسخ" : word(given)}</strong>
      </p>
    );
  }
  const grade = response?.kind === "open" ? response.selfGrade : null;
  if (item.key?.length) {
    const ticks = new Set(response?.kind === "open" ? (response.ticks ?? []) : []);
    const marked = response?.kind === "open" && response.ticks !== undefined;
    return (
      <div className="space-y-2 text-sm">
        <ul className="grid gap-2">
          {item.key.map((point, i) => (
            <li
              key={i}
              className={cn(
                "flex items-center gap-2.5 rounded-lg border px-3 py-2",
                ticks.has(i) ? "border-success/50 bg-success-soft" : marked && "border-destructive/30",
              )}
            >
              <span className="flex size-4 shrink-0 items-center justify-center">
                {ticks.has(i) ? <CheckIcon className="size-4 text-success" /> : marked ? <XIcon className="size-4 text-destructive" /> : null}
              </span>
              <RichText value={point} className="min-w-0 flex-1 leading-6" />
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">
          سوال تشریحی با کلید نمره؛ خودش تیک زده:{" "}
          <strong className="text-foreground">{marked ? `${faNumber(ticks.size)} از ${faNumber(item.key.length)} نکته` : "بی‌پاسخ"}</strong>
        </p>
        <details className="rounded-lg border px-3 py-2">
          <summary className="cursor-pointer text-xs text-muted-foreground select-none">پاسخ کامل</summary>
          <RichText value={item.answer} className="mt-2" />
        </details>
      </div>
    );
  }
  return (
    <div className="space-y-2 text-sm">
      <div className="rounded-lg border px-3 py-2">
        <div className="mb-1 text-xs text-muted-foreground">پاسخ</div>
        <RichText value={item.answer} />
      </div>
      <p className="text-muted-foreground">
        سوال تشریحی؛ خودش نمره داده: <strong className="text-foreground">{grade ? OUTCOME[grade].label : "بی‌پاسخ"}</strong>
      </p>
    </div>
  );
}
