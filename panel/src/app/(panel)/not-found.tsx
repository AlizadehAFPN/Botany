import { SearchXIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

/** A course, person or exam that does not exist (or was deleted). */
export default function PanelNotFound() {
  return (
    <Empty className="min-h-[50vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchXIcon />
        </EmptyMedia>
        <EmptyTitle>پیدا نشد</EmptyTitle>
        <EmptyDescription>این صفحه وجود ندارد یا چیزی که نشان می‌داد پاک شده است.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row justify-center gap-2">
        <Button render={<Link href="/courses" />} nativeButton={false}>
          درس‌ها
        </Button>
        <Button variant="outline" render={<Link href="/people" />} nativeButton={false}>
          افراد
        </Button>
      </EmptyContent>
    </Empty>
  );
}
