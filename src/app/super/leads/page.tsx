// /super/leads — "free demo" requests from the product website (the main domain's home page):
// who, which school, how many students, the mobile (tap to call), and where each stands, with a
// note. Newest first; filter by status. SUPER_ADMIN only.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Phone } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/server/auth/dal";
import { listDemoRequests } from "@/server/product/demo-requests";
import { DEMO_STATUSES, type DemoStatus } from "@/server/product/product-site-schema";
import { LeadForm } from "./lead-form";

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getTranslations("superLeads");
  return (
    <div className="max-w-6xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Leads searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Leads({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("super.manage");
  const t = await getTranslations("superLeads");
  const format = await getFormatter();
  const raw = (await searchParams).status;
  const status = DEMO_STATUSES.includes(raw as DemoStatus) ? (raw as DemoStatus) : null;
  const { rows, counts } = await listDemoRequests({ status });
  const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);
  const chip = (href: string, label: string, n: number, on: boolean) => (
    <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`rounded-full border px-3 py-1 text-sm ${on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"}`}>
      {label} <span className="tabular-nums opacity-80">{format.number(n)}</span>
    </Link>
  );
  return (
    <>
      <nav className="flex flex-wrap gap-2" aria-label={t("status")}>
        {chip("/super/leads", t("all"), total, !status)}
        {DEMO_STATUSES.map((s) => chip(`/super/leads?status=${s}`, t(`statuses.${s}`), counts[s] ?? 0, status === s))}
      </nav>
      {rows.length === 0 ? (
        <p className="rounded-md border p-6 text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="space-y-3" id="leads">
          {rows.map((r) => (
            <li key={r.id} id={`lead-${r.id}`} className="grid gap-3 rounded-md border p-4 md:grid-cols-[1fr_22rem]">
              <div className="space-y-1 text-sm">
                <p className="text-base font-semibold">
                  {r.school}
                  {r.district && <span className="font-normal text-muted-foreground"> · {r.district}</span>}
                </p>
                <p>
                  {r.name}
                  {r.students !== null && <span className="text-muted-foreground"> · {t("students")}: {format.number(r.students)}</span>}
                </p>
                <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
                  <Phone className="size-3.5" aria-hidden />
                  {r.phone}
                </a>
                {r.message && <p className="whitespace-pre-line rounded bg-muted/50 p-2">{r.message}</p>}
                <p className="text-xs text-muted-foreground">{format.dateTime(r.createdAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" })}</p>
              </div>
              <LeadForm id={r.id} status={r.status} note={r.note ?? ""} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
