import { Suspense } from "react";

import { ChapterList, type ChapterSummary } from "@/components/courses/chapter-list";
import { CourseInfoForm } from "@/components/courses/course-info-form";
import { CourseMenu } from "@/components/courses/course-menu";
import { PublishDialog } from "@/components/courses/publish-dialog";
import { VersionList } from "@/components/courses/version-list";
import { CourseStatus, CourseSwatch } from "@/components/course-status";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { faNumber } from "@/lib/format";
import { api } from "@/lib/server/api";
import { loadCourse } from "@/lib/server/course-data";
import { requireAdmin } from "@/lib/server/session";

export async function generateMetadata({ params }: PageProps<"/courses/[courseId]">) {
  const { courseId } = await params;
  await requireAdmin();
  const course = (await api.courses()).find((c) => c.id === decodeURIComponent(courseId));
  return { title: course?.title ?? "درس" };
}

export default function CoursePage({ params }: PageProps<"/courses/[courseId]">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-16 w-80 rounded-xl" />
          <Skeleton className="h-9 w-72 rounded-lg" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      }
    >
      <CourseView params={params} />
    </Suspense>
  );
}

async function CourseView({ params }: { params: PageProps<"/courses/[courseId]">["params"] }) {
  const { courseId } = await params;
  await requireAdmin();
  const { draft, published, versions, latest } = await loadCourse(decodeURIComponent(courseId));
  const course = draft.course;
  const summary = {
    archived: course.archived,
    latest: latest && { version: latest.version, publishedAt: latest.publishedAt, contentHash: latest.contentHash },
    unpublishedChanges: !latest || course.updatedAt > latest.publishedAt,
  };
  const chapters = [...draft.chapters].sort((a, b) => a.position - b.position);
  const count = (items: { chapterId: string; archived?: boolean }[], chapter: string) =>
    items.filter((i) => i.chapterId === chapter && !i.archived).length;
  const wasPublished = published.length > 0;
  const ever = new Set(published);
  const rows: ChapterSummary[] = chapters.map((ch) => ({
    localId: ch.localId,
    title: ch.title,
    section: ch.section,
    position: ch.position,
    archived: ch.archived,
    cards: count(draft.cards, ch.localId),
    questions: count(draft.questions, ch.localId),
    figures: draft.figures.filter((f) => f.chapterId === ch.localId).length,
    published: ever.has(`${course.id}.${ch.localId}`),
    deletable:
      !ever.has(`${course.id}.${ch.localId}`) &&
      ![...draft.cards, ...draft.questions].some((i) => i.chapterId === ch.localId && ever.has(i.id)),
  }));

  return (
    <>
      <PageHeader
        trail={[{ href: "/courses", label: "درس‌ها" }]}
        title={
          <span className="flex items-center gap-3">
            <CourseSwatch color={course.color} size="lg" />
            <span className="min-w-0">
              <span className="block truncate">{course.title}</span>
              {course.subtitle && <span className="block truncate text-sm font-normal text-muted-foreground">{course.subtitle}</span>}
            </span>
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <CourseStatus course={summary} />
            <span className="ltr-text font-mono text-xs">{course.id}</span>
          </span>
        }
        actions={
          <>
            <PublishDialog courseId={course.id} disabled={course.archived} hasChanges={summary.unpublishedChanges} />
            <CourseMenu courseId={course.id} title={course.title} archived={course.archived} canDelete={!wasPublished} />
          </>
        }
      />

      <Tabs defaultValue="chapters" className="gap-4">
        <TabsList>
          <TabsTrigger value="chapters">سرفصل‌ها</TabsTrigger>
          <TabsTrigger value="versions">نسخه‌ها</TabsTrigger>
          <TabsTrigger value="info">مشخصات</TabsTrigger>
        </TabsList>

        <TabsContent value="chapters">
          <ChapterList courseId={course.id} groups={course.parts ?? null} chapters={rows} />
          {chapters.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              {faNumber(draft.images.length)} عکس در این درس. سرفصل‌ها و کارت‌های بایگانی‌شده در نسخهٔ بعدی از گوشی‌ها برداشته می‌شوند، ولی پیشرفت افراد روی آن‌ها می‌ماند.
            </p>
          )}
        </TabsContent>

        <TabsContent value="versions">
          <VersionList courseId={course.id} versions={versions} />
        </TabsContent>

        <TabsContent value="info">
          <CourseInfoForm
            courseId={course.id}
            initial={{
              title: course.title,
              subtitle: course.subtitle ?? "",
              kind: course.kind,
              source: course.source ?? "",
              color: course.color ?? "#4F7A3A",
              description: course.description ?? "",
            }}
          />
        </TabsContent>
      </Tabs>
    </>
  );
}
