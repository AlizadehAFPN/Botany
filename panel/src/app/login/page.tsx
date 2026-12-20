import Image from "next/image";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { signIn } from "@/auth";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { devLoginEnabled } from "@/lib/server/env";
import { currentSession } from "@/lib/server/session";

export const metadata = { title: "ورود" };

/** Where to go after signing in: only the path, so it always stays inside the panel. */
function safeNext(value: string | string[] | undefined): string {
  if (typeof value !== "string") return "/";
  try {
    const url = new URL(value, "http://panel.local");
    // One leading slash: "//host" would be read as another site.
    const path = `${url.pathname.replace(/^\/+/, "/")}${url.search}`;
    return path.startsWith("/login") ? "/" : path;
  } catch {
    return "/";
  }
}

const ERRORS: Record<string, string> = {
  AccessDenied: "این حساب گیت‌هاب اجازهٔ ورود به پنل را ندارد.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="relative flex min-h-svh items-center justify-center overflow-hidden p-6">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,var(--primary-soft),transparent_60%)]"
      />
      <div className="relative w-full max-w-sm rounded-2xl bg-card p-8 shadow-xl shadow-black/5 ring-1 ring-foreground/10">
        <div className="flex flex-col items-center gap-4 text-center">
          <Image src="/logo.svg" alt="" width={64} height={64} className="rounded-2xl shadow-md" priority />
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold">پنل بوتانی</h1>
            <p className="text-sm text-muted-foreground">درس‌ها، انتشار و افراد اپ، در یک جا.</p>
          </div>
        </div>
        <div className="mt-8">
          <Suspense fallback={<Skeleton className="h-10 w-full rounded-lg" />}>
            <SignInOptions searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function SignInOptions({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const next = safeNext(params.callbackUrl);
  if (await currentSession()) redirect(next);
  const error = typeof params.error === "string" ? (ERRORS[params.error] ?? "ورود ناموفق بود. دوباره امتحان کن.") : null;

  async function withGithub() {
    "use server";
    await signIn("github", { redirectTo: next });
  }

  async function withDev() {
    "use server";
    if (!devLoginEnabled) return;
    await signIn("dev", { redirectTo: next });
  }

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-center text-sm text-destructive">
          {error}
        </p>
      )}
      <form action={withGithub}>
        <Button type="submit" size="lg" className="h-10 w-full gap-2 text-sm">
          <GithubMark />
          ورود با گیت‌هاب
        </Button>
      </form>
      {devLoginEnabled && (
        <form action={withDev}>
          <Button type="submit" variant="outline" size="lg" className="h-10 w-full text-sm">
            ورود حالت توسعه (فقط روی این کامپیوتر)
          </Button>
        </form>
      )}
      <p className="pt-2 text-center text-xs text-muted-foreground">فقط حساب‌هایی که اجازه دارند می‌توانند وارد شوند.</p>
    </div>
  );
}

function GithubMark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="size-4 fill-current">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}
