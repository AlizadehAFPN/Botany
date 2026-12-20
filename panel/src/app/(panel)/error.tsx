"use client";

import { RotateCwIcon, ServerCrashIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

/** A page whose data could not be loaded: usually the server is unreachable for a moment. */
export default function PanelError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <Empty className="min-h-[50vh]">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ServerCrashIcon />
        </EmptyMedia>
        <EmptyTitle>اطلاعات بارگذاری نشد</EmptyTitle>
        <EmptyDescription>ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کن و دوباره امتحان کن.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={() => retry()}>
          <RotateCwIcon />
          تلاش دوباره
        </Button>
      </EmptyContent>
    </Empty>
  );
}
