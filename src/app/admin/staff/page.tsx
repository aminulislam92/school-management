// /admin/staff?show=inactive&q=রহিমা — teachers and staff, with their login and roles. ?added=<id>: just
// added from the new-staff form (T2.17).
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarCheck, CheckCircle2, Search, UserPlus, UserRound, FileUp, Inbox, IdCard } from "lucide-react";
import { cn } from "cn";
import { ExportLinks } from "@/components/export-links";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { pendingChanges } from "@/server/staff/change-requests";
import { listStaff, STAFF_CATEGORIES, staffCategoryParam, type StaffListFilter } from "@/server/staff/staff";
import { signedFileUrl } from "@/server/storage/signed-url";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const SHOW = ["active", "inactive", "all"] as const;

export default function StaffPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <Staff searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Staff({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("staff.manage");
  await connection(); // photo addresses depend on the current time
  const t = await getTranslations("staffPage");
  const tl = await getTranslations("staffLogin");
  const bn = (await getLocale()) === "bn";
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const show = (SHOW as readonly string[]).includes(one(sp.show)) ? (one(sp.show) as StaffListFilter["show"]) : "active";
  const q = one(sp.q).trim().slice(0, 60);
  const category = staffCategoryParam(one(sp.category));
  const { sdb } = await getSchoolDb();
  const rows = await listStaff(sdb, { q, show, category });
  // T2.17: just saved from the new-staff form ("save and back to the list"): named, marked, a link to their login
  const addedId = Number(one(sp.added)) || 0;
  const added = addedId ? await sdb.staff.findFirst({ where: { id: addedId }, select: { id: true, nameBn: true, nameEn: true } }) : null;
  const waitingChanges = await pendingChanges(sdb); // T11.5
  const tc = await getTranslations("staffChanges");
  const href = (s: string, c: StaffListFilter["category"] = category) =>
    `/admin/staff?${new URLSearchParams({ ...(s !== "active" ? { show: s } : {}), ...(c ? { category: c } : {}), ...(q ? { q } : {}) })}`;

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/staff/requests" className={buttonVariants({ variant: waitingChanges ? "default" : "outline" })} id="staff-requests-link">
            <Inbox className="size-4" />
            {tc("link", { n: waitingChanges })}
          </Link>
          {/* everyone active's ID cards: a PDF in a new tab */}
          <a href="/api/pdf/staff-id-cards?category=TEACHER" target="_blank" rel="noopener" className={buttonVariants({ variant: "outline" })} id="teacher-id-cards">
            <IdCard className="size-4" />
            {t("idCardsTeachers")}
          </a>
          <a href="/api/pdf/staff-id-cards?category=STAFF" target="_blank" rel="noopener" className={buttonVariants({ variant: "outline" })} id="staff-id-cards">
            <IdCard className="size-4" />
            {t("idCardsStaff")}
          </a>
          {/* the same cards for a PVC card printer: one face per card-sized page */}
          <a href="/api/pdf/staff-id-cards?category=ALL&layout=pvc" target="_blank" rel="noopener" className={buttonVariants({ variant: "ghost" })} id="staff-id-cards-pvc" title={t("idCardsPvcHint")}>
            <IdCard className="size-4" />
            {t("idCardsPvc")}
          </a>
          <Link href="/admin/staff/attendance" className={buttonVariants({ variant: "outline" })}>
            <CalendarCheck className="size-4" />
            {t("attendance")}
          </Link>
          <Link href="/admin/staff/import" className={buttonVariants({ variant: "outline" })} id="staff-import-link">
            <FileUp className="size-4" />
            {t("importCsv")}
          </Link>
          <Link href="/admin/staff/new" className={buttonVariants()}>
            <UserPlus className="size-4" />
            {t("add")}
          </Link>
        </div>
      </div>
      {one(sp.deleted) === "1" && (
        <p id="staff-deleted" role="status" className="flex items-center gap-2 rounded-md border border-emerald-600/40 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          <CheckCircle2 className="size-4 shrink-0" />
          {t("deletedNote")}
        </p>
      )}
      {added && (
        <p id="staff-added" role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-emerald-600/40 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
          <CheckCircle2 className="size-4 shrink-0" />
          {t("addedNote", { name: (bn && added.nameBn) || added.nameEn })}
          <Link href={`/admin/staff/${added.id}#login`} className="font-medium underline underline-offset-2">{t("addedLogin")}</Link>
          <Link href="/admin/staff/new" className="font-medium underline underline-offset-2">{t("addAnother")}</Link>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label={t("show")} className="flex gap-1 rounded-lg border p-0.5">
          {SHOW.map((s) => (
            <Link key={s} href={href(s)} aria-current={s === show ? "page" : undefined} className={cn("rounded-md px-3 py-1 text-sm", s === show ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {t(`shows.${s}`)}
            </Link>
          ))}
        </nav>
        <nav aria-label={t("category")} className="flex gap-1 rounded-lg border p-0.5" id="staff-category">
          {[undefined, ...STAFF_CATEGORIES].map((c) => (
            <Link key={c ?? "all"} href={href(show, c)} aria-current={c === category ? "page" : undefined} className={cn("rounded-md px-3 py-1 text-sm", c === category ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {c ? t(`categories.${c}`) : t("categoryAll")}
            </Link>
          ))}
        </nav>
        <form role="search" action="/admin/staff" className="flex flex-1 gap-2">
          {show !== "active" && <input type="hidden" name="show" value={show} />}
          {category && <input type="hidden" name="category" value={category} />}
          <Input key={q} id="staff-q" name="q" type="search" defaultValue={q} placeholder={t("searchHint")} aria-label={t("search")} className="max-w-xs" />
          <Button type="submit" size="sm" variant="outline" className="h-8">
            <Search className="size-4" />
            {t("search")}
          </Button>
        </form>
        <ExportLinks report="staff" query={href(show).split("?")[1] ?? ""} idPrefix="staff" />
      </div>

      {rows.length === 0 ? (
        <p id="list-empty" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{q ? t("noMatch") : t("empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12"><span className="sr-only">{t("photo")}</span></TableHead>
                <TableHead>{t("name")}</TableHead>
                <TableHead>{t("designation")}</TableHead>
                <TableHead>{t("phone")}</TableHead>
                <TableHead>{t("login")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((s) => {
                const photo = signedFileUrl(s.photoUrl);
                const name = bn ? (s.nameBn ?? s.nameEn) : s.nameEn;
                return (
                  <TableRow key={s.id} data-staff={s.phone} data-added={s.id === added?.id || undefined} className={cn(!s.isActive && "text-muted-foreground", s.id === added?.id && "bg-emerald-50 dark:bg-emerald-950/40")}>
                    <TableCell className="py-1.5">
                      <div className="flex h-12 w-9 items-center justify-center overflow-hidden rounded border bg-muted text-muted-foreground">
                        {/* eslint-disable-next-line @next/next/no-img-element -- our own small, already-resized file */}
                        {photo ? <img src={photo} alt={name} className="size-full object-cover" /> : <UserRound className="size-5" />}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Link href={`/admin/staff/${s.id}`} className="font-medium hover:underline">{name}</Link>
                      {bn && s.nameBn && <div className="text-xs text-muted-foreground">{s.nameEn}</div>}
                      {!s.isActive && <Badge variant="outline" className="ml-1">{t("inactive")}</Badge>}
                    </TableCell>
                    <TableCell className="text-sm">{s.designation}</TableCell>
                    <TableCell className="text-sm tabular-nums">{s.phone}</TableCell>
                    <TableCell>
                      {s.user ? (
                        <div className="flex flex-wrap gap-1">
                          {s.user.roles.map((r) => (
                            <Badge key={r.role} variant="outline">{tl(`roleNames.${r.role}`)}</Badge>
                          ))}
                          {!s.user.isActive && <Badge variant="destructive">{t("loginOff")}</Badge>}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">{t("noLogin")}</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
