// /super/help?status=OPEN — every school's help requests (T6.16), newest activity first.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { listAllHelp } from "@/server/help/help";
import { HELP_STATUSES, type HelpStatus } from "@/server/help/help-schema";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SuperHelpPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("help");
  return (
    <div className="max-w-5xl space-y-5">
      <h1 className="text-2xl font-semibold">{t("superTitle")}</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("super.manage");
  const t = await getTranslations("help");
  const format = await getFormatter();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const status = (HELP_STATUSES as readonly string[]).includes(one(sp.status)) ? (one(sp.status) as HelpStatus) : one(sp.status) === "ALL" ? "ALL" : "OPEN";
  const page = Math.max(1, Math.min(1000, Number(one(sp.page)) || 1));
  const list = await listAllHelp(status, page);
  const href = (s: string, p = 1) => `/super/help?status=${s}${p > 1 ? `&page=${p}` : ""}`;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground" id="help-open-count">{t("openCount", { n: list.open })}</p>
      <nav className="flex flex-wrap gap-1 rounded-lg border p-0.5" aria-label={t("status")}>
        {[...HELP_STATUSES, "ALL" as const].map((s) => (
          <Link key={s} href={href(s)} aria-current={s === status ? "page" : undefined} className={cn("rounded-md px-3 py-1 text-sm", s === status ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {s === "ALL" ? t("all") : t(`statuses.${s}`)}
          </Link>
        ))}
      </nav>
      {list.rows.length === 0 ? (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="divide-y rounded-md border" id="help-list">
          {list.rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
              <span className="font-mono text-xs">{r.number}</span>
              <Link href={`/super/help/${r.id}`} className="font-medium hover:underline">{r.subject}</Link>
              <span className="text-muted-foreground">· {r.school.nameBn} ({r.school.code})</span>
              <Badge variant="outline">{t(`categories.${r.category}`)}</Badge>
              <Badge variant={r.status === "OPEN" || r.status === "IN_PROGRESS" ? "default" : "outline"}>{t(`statuses.${r.status}`)}</Badge>
              <span className="ml-auto text-xs text-muted-foreground">{t("answers", { n: r._count.replies })} · {format.dateTime(r.updatedAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</span>
            </li>
          ))}
        </ul>
      )}
      {list.pages > 1 && (
        <nav className="flex gap-3 text-sm">
          {page > 1 && <Link href={href(status, page - 1)} className="underline">{t("prev")}</Link>}
          {page < list.pages && <Link href={href(status, page + 1)} className="underline">{t("next")}</Link>}
        </nav>
      )}
    </div>
  );
}
