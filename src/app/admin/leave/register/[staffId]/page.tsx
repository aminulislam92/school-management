// /admin/leave/register/[staffId]?year=2026 — one staff member's leave register for a year (T8.7),
// like the paper "ছুটির রেজিস্টার": details on top, the opening ("জের"), every month with the
// dates and, per kind of leave, what was due / taken / left, the year's total. The admin sees
// anyone's and sets the opening; a staff member sees only their own. Excel and PDF.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";
import { ExportLinks } from "@/components/export-links";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { saveLeaveOpeningsAction } from "@/server/staff/leave-actions";
import { leaveRegisterOf, type RegisterCell } from "@/server/staff/leave";
import { OpeningForm } from "../../_components/opening-form";
import { rangeText } from "../../_components/leave-bits";

type Params = Promise<{ staffId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default function LeaveRegisterPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full max-w-6xl" />}>
      <Register params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Register({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const user = await requirePermission("leave.apply");
  await connection(); // "this year"
  const t = await getTranslations("leave");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const { school, sdb } = await getSchoolDb();
  const staffId = Number((await params).staffId);
  const thisYear = Number(toDhakaYmd(new Date()).slice(0, 4));
  const asked = Number(one((await searchParams).year));
  const year = Number.isInteger(asked) && asked >= 2000 && asked <= thisYear + 1 ? asked : thisYear;
  const admin = can(user.roles, "leave.approve");
  const r = Number.isInteger(staffId) && staffId > 0 ? await leaveRegisterOf(sdb, staffId, year) : null;
  // someone else's register: admins only (404, never "forbidden": that would say it exists)
  if (!r || (!admin && r.staff.userId !== user.id)) notFound();

  const name = (x: { nameBn: string | null; nameEn: string }) => (bn ? x.nameBn || x.nameEn : x.nameEn);
  const num = (n: number) => format.number(n);
  const day = (ymd: string) => format.dateTime(dateOnly(ymd), { day: "numeric", month: "short", timeZone: "UTC" });
  const monthName = (ym: string) => format.dateTime(dateOnly(`${ym}-01`), { month: "long", timeZone: "UTC" });
  const typeName = new Map(r.types.map((ty) => [ty.id, bn ? ty.nameBn : ty.nameEn]));
  const href = (y: number) => `/admin/leave/register/${r.staff.id}?year=${y}`;
  const cells = (row: RegisterCell[]) =>
    row.map((c) => {
      const limited = c.start !== null;
      const tone = (n: number | null) => (n !== null && n < 0 ? "font-semibold text-red-700 dark:text-red-400" : undefined);
      return limited ? (
        [
          <td key={`${c.typeId}s`} className="border-l p-1.5 text-center tabular-nums text-muted-foreground">{num(c.start!)}</td>,
          <td key={`${c.typeId}t`} className="p-1.5 text-center tabular-nums">{c.taken ? num(c.taken) : "—"}</td>,
          <td key={`${c.typeId}l`} className={cn("p-1.5 text-center font-medium tabular-nums", tone(c.left))}>{num(c.left!)}</td>,
        ]
      ) : (
        [
          <td key={`${c.typeId}t`} className="border-l p-1.5 text-center tabular-nums">{c.taken ? num(c.taken) : "—"}</td>,
          <td key={`${c.typeId}l`} className="p-1.5 text-center tabular-nums text-muted-foreground">{num(c.total)}</td>,
        ]
      );
    });
  const details: [string, string | null][] = [
    [t("reg.name"), name(r.staff)],
    [t("reg.designation"), r.staff.designation],
    [t("reg.grade"), r.staff.grade],
    [t("reg.indexNo"), r.staff.indexNo],
    [t("reg.joining"), r.staff.joiningDate ? format.dateTime(dateOnly(r.staff.joiningDate), { dateStyle: "long", timeZone: "UTC" }) : null],
    [t("reg.qualification"), r.staff.qualification],
  ];

  return (
    <div className="max-w-6xl space-y-5 print:max-w-none">
      <Link href={admin ? "/admin/leave/balances" : "/admin/leave"} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground print:hidden">
        <ArrowLeft className="size-4" />
        {admin ? t("tabs.balances") : t("tabs.mine")}
      </Link>
      <div className="text-center">
        <p className="text-lg font-semibold">{bn ? school.nameBn : school.nameEn}</p>
        <h1 className="text-xl font-semibold">{t("reg.title")} — {format.number(year, { useGrouping: false })}</h1>
      </div>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href={href(year - 1)} aria-label={t("prevYear")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
          <ChevronLeft className="size-4" />
        </Link>
        <span id="year" className="min-w-16 text-center font-medium tabular-nums">{format.number(year, { useGrouping: false })}</span>
        {year <= thisYear && (
          <Link href={href(year + 1)} aria-label={t("nextYear")} className={buttonVariants({ variant: "outline", size: "icon-sm" })}>
            <ChevronRight className="size-4" />
          </Link>
        )}
        <span className="ml-auto">
          <ExportLinks report="leave-register" query={`staff=${r.staff.id}&year=${year}`} idPrefix="leave-register" />
        </span>
      </div>

      <dl id="staff-details" className="grid gap-x-6 gap-y-1 rounded-md border p-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {details.map(([k, v]) => (
          <div key={k} className="flex gap-2">
            <dt className="text-muted-foreground">{k}:</dt>
            <dd className="font-medium">{v || "—"}</dd>
          </div>
        ))}
      </dl>

      <div className="overflow-x-auto rounded-md border">
        <table id="register" className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b bg-muted/50">
              <th rowSpan={2} className="p-1.5 text-left font-medium">{t("reg.month")}</th>
              <th rowSpan={2} className="p-1.5 text-left font-medium">{t("reg.dates")}</th>
              {r.types.map((ty) => (
                <th key={ty.id} colSpan={ty.daysPerYear === null ? 2 : 3} className="border-l p-1.5 text-center font-medium">
                  {typeName.get(ty.id)}
                  <span className="block font-normal text-muted-foreground">{ty.daysPerYear === null ? t("noLimit") : t("quotaN", { n: ty.daysPerYear })}</span>
                </th>
              ))}
              <th rowSpan={2} className="border-l p-1.5 text-left font-medium">{t("reg.approvedBy")}</th>
            </tr>
            <tr className="border-b bg-muted/30">
              {r.types.flatMap((ty) =>
                ty.daysPerYear === null
                  ? [<th key={`${ty.id}t`} className="border-l p-1 font-normal">{t("reg.taken")}</th>, <th key={`${ty.id}a`} className="p-1 font-normal">{t("reg.soFar")}</th>]
                  : [<th key={`${ty.id}s`} className="border-l p-1 font-normal">{t("reg.due")}</th>, <th key={`${ty.id}t`} className="p-1 font-normal">{t("reg.taken")}</th>, <th key={`${ty.id}l`} className="p-1 font-normal">{t("reg.left")}</th>],
              )}
            </tr>
          </thead>
          <tbody>
            <tr className="border-b bg-muted/20" data-row="opening">
              <td className="p-1.5 font-medium">{t("reg.opening")}</td>
              <td className="p-1.5 text-muted-foreground">{Object.values(r.openingNotes)[0] ?? ""}</td>
              {cells(r.opening)}
              <td className="border-l p-1.5" />
            </tr>
            {r.months.map((m) => (
              <tr key={m.ym} data-month={m.ym} className="border-b align-top">
                <td className="p-1.5 font-medium whitespace-nowrap">{monthName(m.ym)}</td>
                <td className="p-1.5">
                  {m.lines.map((l) => (
                    <p key={`${l.id}-${l.from}`} className="whitespace-nowrap">
                      {l.from === l.to ? day(l.from) : `${day(l.from)} – ${day(l.to)}`}
                      <span className="text-muted-foreground"> · {typeName.get(l.typeId)}, {t("daysN", { n: l.days })}</span>
                    </p>
                  ))}
                </td>
                {cells(m.cells)}
                <td className="border-l p-1.5 text-muted-foreground">
                  {[...new Set(m.lines.map((l) => r.deciders[l.id]).filter(Boolean).map((d) => name(d!)))].join(", ")}
                </td>
              </tr>
            ))}
            <tr className="bg-muted/50 font-medium" data-row="total">
              <td className="p-1.5">{t("reg.total")}</td>
              <td className="p-1.5" />
              {cells(r.total)}
              <td className="border-l p-1.5" />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{t("reg.legend")}</p>

      {r.waiting.length > 0 && (
        <div className="space-y-1 text-sm" id="waiting">
          <p className="font-medium">{t("reg.waiting")}</p>
          <ul className="list-inside list-disc text-muted-foreground">
            {await Promise.all(
              r.waiting.map(async (w) => (
                <li key={w.id}>
                  {await rangeText(w.from, w.to)} — {bn ? w.type.nameBn : w.type.nameEn}, {t("daysN", { n: w.days })}
                </li>
              )),
            )}
          </ul>
        </div>
      )}

      <div className="hidden grid-cols-2 gap-16 pt-16 text-center text-sm print:grid">
        <p className="border-t pt-1">{t("reg.signStaff")}</p>
        <p className="border-t pt-1">{t("reg.signHead")}</p>
      </div>

      {admin && (
        <details className="rounded-md border p-3 print:hidden" id="opening">
          <summary className="cursor-pointer font-medium">{t("reg.openingTitle")}</summary>
          <p className="mt-1 mb-3 text-sm text-muted-foreground">{t("reg.openingHint")}</p>
          <OpeningForm
            action={saveLeaveOpeningsAction.bind(null, r.staff.id, year)}
            types={r.types.map((ty) => ({ id: ty.id, label: typeName.get(ty.id)!, days: r.opening.find((c) => c.typeId === ty.id)?.taken ?? 0 }))}
            note={Object.values(r.openingNotes)[0] ?? ""}
          />
        </details>
      )}
    </div>
  );
}
