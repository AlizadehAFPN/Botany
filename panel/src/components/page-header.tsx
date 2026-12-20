import { ChevronLeftIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/** The top of a page: where it sits, its title, a line about it, and its main actions. */
export function PageHeader({
  title,
  description,
  actions,
  trail,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  trail?: { href: string; label: string }[];
}) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        {trail && trail.length > 0 && (
          <nav aria-label="مسیر" className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            {trail.map((t) => (
              <span key={t.href} className="flex items-center gap-1">
                <Link href={t.href} className="rounded hover:text-foreground focus-visible:outline-2">
                  {t.label}
                </Link>
                <ChevronLeftIcon className="size-3.5" />
              </span>
            ))}
          </nav>
        )}
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {description && <div className="text-sm text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
