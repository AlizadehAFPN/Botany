"use client";

import type { DraftCard, DraftChapter, DraftFigure, DraftQuestion } from "@core/draft";
import { useState } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { faNumber } from "@/lib/format";

import { imagesIn, useEditor } from "../editor/editor-context";
import { CardList } from "./card-list";
import { ChapterSettings } from "./chapter-settings";
import { ImageGallery } from "./image-gallery";
import { QuestionList } from "./question-list";
import { SummaryEditor } from "./summary-editor";

export type ChapterTab = "text" | "cards" | "questions" | "images" | "settings";

export interface ChapterRef {
  localId: string;
  title: string;
}

/** The chapter's parts, one tab each. Every tab stays mounted, so switching never loses unsaved text. */
export function ChapterTabs({
  initialTab,
  chapter,
  chapters,
  cards,
  questions,
  figures,
  wasPublished,
  contentPublished,
}: {
  initialTab: ChapterTab;
  chapter: DraftChapter;
  /** Other chapters of the course in reading order, for moving cards and questions. */
  chapters: ChapterRef[];
  cards: DraftCard[];
  questions: DraftQuestion[];
  figures: DraftFigure[];
  wasPublished: boolean;
  contentPublished: boolean;
}) {
  const { images } = useEditor();
  const [tab, setTab] = useState<ChapterTab>(initialTab);
  const change = (value: ChapterTab) => {
    setTab(value);
    // In the address, so a reload or a shared link opens the same tab.
    const url = new URL(window.location.href);
    if (value === "text") url.searchParams.delete("tab");
    else url.searchParams.set("tab", value);
    // `null` state: Next.js then takes the new address into its router, so a refresh keeps it.
    window.history.replaceState(null, "", url);
  };
  const count = (n: number) => <span className="text-xs text-muted-foreground tabular-nums">{faNumber(n)}</span>;
  const others = chapters.filter((c) => c.localId !== chapter.localId);

  return (
    <Tabs value={tab} onValueChange={(v) => change(v as ChapterTab)} className="gap-4">
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <TabsList>
          <TabsTrigger value="text">متن</TabsTrigger>
          <TabsTrigger value="cards">
            کارت‌ها {count(cards.filter((c) => !c.archived).length)}
          </TabsTrigger>
          <TabsTrigger value="questions">
            سوال‌ها {count(questions.filter((q) => !q.archived).length)}
          </TabsTrigger>
          <TabsTrigger value="images">
            عکس‌ها {count(imagesIn(images, chapter.assetDir).length)}
          </TabsTrigger>
          <TabsTrigger value="settings">مشخصات</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="text" keepMounted>
        <SummaryEditor chapter={chapter} />
      </TabsContent>
      <TabsContent value="cards" keepMounted>
        <CardList chapter={chapter} cards={cards} chapters={others} />
      </TabsContent>
      <TabsContent value="questions" keepMounted>
        <QuestionList chapter={chapter} questions={questions} chapters={others} />
      </TabsContent>
      <TabsContent value="images" keepMounted>
        <ImageGallery chapter={chapter} cards={cards} questions={questions} figures={figures} />
      </TabsContent>
      <TabsContent value="settings" keepMounted>
        <ChapterSettings chapter={chapter} wasPublished={wasPublished} contentPublished={contentPublished} />
      </TabsContent>
    </Tabs>
  );
}
