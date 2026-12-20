import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

/** An address the panel does not have. */
export default function NotFound() {
  return (
    <Empty className="min-h-svh">
      <EmptyHeader>
        <EmptyTitle>این صفحه وجود ندارد</EmptyTitle>
        <EmptyDescription>نشانی را بررسی کن یا به صفحهٔ اول برگرد.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button render={<Link href="/" />} nativeButton={false}>
          صفحهٔ اول
        </Button>
      </EmptyContent>
    </Empty>
  );
}
