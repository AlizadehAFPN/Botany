import { Suspense } from "react";

import { signOut } from "@/auth";
import { AppSidebar } from "@/components/app-sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { UserMenu } from "@/components/user-menu";
import { serverName } from "@/lib/server/env";
import { requireAdmin } from "@/lib/server/session";

/** Every signed-in page: the side menu, a top bar, and the page. */
export default function PanelLayout({ children }: LayoutProps<"/">) {
  return (
    <SidebarProvider>
      <AppSidebar server={serverName()} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 rounded-t-xl border-b bg-background/80 px-4 backdrop-blur supports-backdrop-filter:bg-background/70">
          <SidebarTrigger className="-ms-1" />
          <Separator orientation="vertical" className="me-1 data-[orientation=vertical]:h-4" />
          <div className="flex-1" />
          <ThemeToggle />
          <Suspense fallback={<Skeleton className="size-8 rounded-full" />}>
            <CurrentUser />
          </Suspense>
        </header>
        <div className="@container/main mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

async function CurrentUser() {
  const admin = await requireAdmin();
  async function signOutAction() {
    "use server";
    await signOut({ redirectTo: "/login" });
  }
  return <UserMenu name={admin.name} login={admin.login} image={admin.image} signOutAction={signOutAction} />;
}
