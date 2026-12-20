"use client";

import { BookOpenIcon, LayoutDashboardIcon, UsersIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import type { ServerName } from "@/lib/server/env";

const NAV = [
  { href: "/", label: "نمای کلی", icon: LayoutDashboardIcon },
  { href: "/courses", label: "درس‌ها", icon: BookOpenIcon },
  { href: "/people", label: "افراد", icon: UsersIcon },
] as const;

const SERVER_LABEL: Record<ServerName, { title: string; hint: string; dot: string }> = {
  production: { title: "سرور اصلی", hint: "تغییرها به گوشی‌ها می‌رسد", dot: "bg-success" },
  staging: { title: "سرور آزمایشی", hint: "برای امتحان؛ دادهٔ واقعی نیست", dot: "bg-warning" },
  local: { title: "سرور محلی", hint: "روی همین کامپیوتر", dot: "bg-info" },
};

export function AppSidebar({ server }: { server: ServerName }) {
  const label = SERVER_LABEL[server];

  return (
    <Sidebar side="right" variant="inset" dir="rtl">
      <SidebarHeader>
        <Link href="/" className="flex items-center gap-3 rounded-lg p-2 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring">
          <Image src="/logo.svg" alt="" width={36} height={36} className="rounded-xl shadow-sm" />
          <div className="leading-tight">
            <div className="font-bold">بوتانی</div>
            <div className="text-xs text-muted-foreground">پنل مدیریت</div>
          </div>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            {/* The current path is known only per request: the links render at once, the highlight follows. */}
            <Suspense fallback={<NavLinks pathname={null} />}>
              <CurrentNavLinks />
            </Suspense>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <div className="flex items-start gap-2.5 rounded-lg border border-sidebar-border bg-card/60 p-3">
          <span className={`mt-1.5 size-2 shrink-0 rounded-full ${label.dot}`} />
          <div className="leading-tight">
            <div className="text-xs font-medium">{label.title}</div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">{label.hint}</div>
          </div>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function CurrentNavLinks() {
  return <NavLinks pathname={usePathname()} />;
}

function NavLinks({ pathname }: { pathname: string | null }) {
  const { isMobile, setOpenMobile } = useSidebar();
  const isActive = (href: string) =>
    pathname !== null && (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
  return (
    <SidebarMenu>
      {NAV.map(({ href, label: text, icon: Icon }) => (
        <SidebarMenuItem key={href}>
          <SidebarMenuButton
            isActive={isActive(href)}
            render={<Link href={href} onClick={() => isMobile && setOpenMobile(false)} />}
            className="h-9"
          >
            <Icon />
            <span>{text}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}
