import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ChapterTabs, type ChapterTab } from "@/components/chapter/chapter-tabs";
import { CourseSwatch } from "@/components/course-status";
import { EditorProvider } from "@/components/editor/editor-context";
import { PageHeader } from "@/components/page-header";
import { PublishDialog } from "@/components/courses/publish-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { loadCourse, readingOrder } from "@/lib/server/course-data";
import { requireAdmin } from "@/lib/server/session";

type Props = PageProps<"/courses/[courseId]/chapters/[chapterId]">;

const TABS: ChapterTab[] = ["text", "cards", "questions", "images", "settings"];

export async function generateMetadata({ params }: Props) {
  const { courseId, chapterId } = await params;
  await requireAdmin();
  const { draft } = await loadCourse(decodeURIComponent(courseId));
  const chapter = draft.chapters.find((c) => c.localId === decodeURIComponent(chapterId));
  return { title: chapter ? `${chapter.title} · ${draft.course.title}` : "سرفصل" };
}

export default function ChapterPage({ params, searchParams }: Props) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-16 w-96 max-w-full rounded-xl" />
          <Skeleton className="h-9 w-[28rem] max-w-full rounded-lg" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      }
    >
      <ChapterView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ChapterView({ params, searchParams }: Props) {
  const [{ courseId: rawCourse, chapterId: rawChapter }, query] = await Promise.all([params, searchParams]);
  await requireAdmin();
  const courseId = decodeURIComponent(rawCourse);
  const chapterId = decodeURIComponent(rawChapter);
  const { draft, published, latest } = await loadCourse(courseId);
  const course = draft.course;
  const chapter = draft.chapters.find((c) => c.localId === chapterId);
  if (!chapter) notFound();

  const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;
  const cards = draft.cards.filter((c) => c.chapterId === chapterId).sort(byPosition);
  const questions = draft.questions.filter((q) => q.chapterId === chapterId).sort(byPosition);
  const figures = draft.figures.filter((f) => f.chapterId === chapterId);
  const tags = [...new Set([...draft.cards, ...draft.questions].flatMap((i) => i.tags))].sort((a, b) => a.localeCompare(b, "fa"));
  const order = readingOrder(draft.chapters, course.parts);
  const at = order.findIndex((c) => c.localId === chapterId);
  const previous = at > 0 ? order[at - 1] : null;
  const next = at >= 0 && at < order.length - 1 ? order[at + 1] : null;
  const href = (localId: string) => `/courses/${encodeURIComponent(courseId)}/chapters/${encodeURIComponent(localId)}`;
  const tab = TABS.includes(query.tab as ChapterTab) ? (query.tab as ChapterTab) : "text";
  const wasPublished = published.includes(`${courseId}.${chapterId}`);
  const hasChanges = !latest || course.updatedAt > latest.publishedAt;

  return (
    <EditorProvider courseId={courseId} images={draft.images} published={published} lastPublishedAt={latest?.publishedAt ?? null} tags={tags}>
      <PageHeader
        trail={[
          { href: "/courses", label: "درس‌ها" },
          { href: `/courses/${encodeURIComponent(courseId)}`, label: course.title },
        ]}
        title={
          <span className="flex items-center gap-3">
            <CourseSwatch color={course.color} />
            <span className="min-w-0">
              <span className="block">{chapter.title}</span>
            </span>
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            {chapter.archived ? (
              <Badge variant="secondary">بایگانی</Badge>
            ) : wasPublished ? (
              <Badge className="bg-success-soft text-success">منتشرشده</Badge>
            ) : (
              <Badge className="bg-gold-soft text-gold">تازه</Badge>
            )}
            {chapter.section && <span>بخش {chapter.section}</span>}
            {at >= 0 && (
              <span>
                سرفصل {(at + 1).toLocaleString("fa-IR")} از {order.length.toLocaleString("fa-IR")}
              </span>
            )}
          </span>
        }
        actions={
          <>
            <div className="flex items-center">
              <Button
                variant="ghost"
                size="icon"
                disabled={!previous}
                aria-label={previous ? `سرفصل قبلی: ${previous.title}` : "سرفصل قبلی"}
                title={previous?.title}
                render={previous ? <Link href={href(previous.localId)} /> : undefined}
                nativeButton={!previous}
              >
                <ChevronRightIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={!next}
                aria-label={next ? `سرفصل بعدی: ${next.title}` : "سرفصل بعدی"}
                title={next?.title}
                render={next ? <Link href={href(next.localId)} /> : undefined}
                nativeButton={!next}
              >
                <ChevronLeftIcon />
              </Button>
            </div>
            <PublishDialog courseId={courseId} disabled={course.archived} hasChanges={hasChanges} />
          </>
        }
      />
      <ChapterTabs
        key={chapterId}
        initialTab={tab}
        chapter={chapter}
        chapters={readingOrder(draft.chapters, course.parts).map((c) => ({ localId: c.localId, title: c.title }))}
        cards={cards}
        questions={questions}
        figures={figures}
        wasPublished={wasPublished}
        contentPublished={[...cards, ...questions].some((i) => published.includes(i.id))}
      />
    </EditorProvider>
  );
}
