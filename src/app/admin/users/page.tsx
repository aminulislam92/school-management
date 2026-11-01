// /admin/users?kind=student&status=inactive&q=... — every login in the school.
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { listUsers, parseUserFilter, USER_KINDS, USER_STATUSES, USERS_PAGE_SIZE, type UserFilter } from "@/server/users/users";
import { setUserActiveAction } from "@/server/users/users-actions";
import { RowActionButton } from "../academic/_components/row-action-button";
import { ResetPasswordButton } from "./reset-password-button";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default function UsersPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
        <Users searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function href(f: UserFilter, change: Partial<UserFilter>) {
  const n = { ...f, ...change };
  const sp = new URLSearchParams();
  if (n.kind !== "all") sp.set("kind", n.kind);
  if (n.status !== "active") sp.set("status", n.status);
  if (n.q) sp.set("q", n.q);
  if (n.page > 1) sp.set("page", String(n.page));
  const s = sp.toString();
  return s ? `/admin/users?${s}` : "/admin/users";
}

async function Users({ searchParams }: { searchParams: SearchParams }) {
  const me = await requirePermission("user.manage");
  await connection(); // "locked until" compares with the current time
  const t = await getTranslations("usersPage");
  const tl = await getTranslations("staffLogin");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const f = parseUserFilter(await searchParams);
  const { sdb } = await getSchoolDb();
  const list = await listUsers(sdb, f);
  const now = new Date();
  const from = (list.page - 1) * USERS_PAGE_SIZE + 1;

  return (
    <div className="max-w-6xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label={t("kind")} className="flex gap-1 rounded-lg border p-0.5">
          {USER_KINDS.map((k) => (
            <Link key={k} href={href(f, { kind: k, page: 1 })} aria-current={k === f.kind ? "page" : undefined} className={cn("rounded-md px-3 py-1 text-sm", k === f.kind ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {t(`kinds.${k}`)}
            </Link>
          ))}
        </nav>
        <form role="search" action="/admin/users" className="flex flex-1 flex-wrap gap-2">
          {f.kind !== "all" && <input type="hidden" name="kind" value={f.kind} />}
          <select key={f.status} name="status" defaultValue={f.status} aria-label={t("status")} className={selectClass}>
            {USER_STATUSES.map((s) => (
              <option key={s} value={s}>{t(`statuses.${s}`)}</option>
            ))}
          </select>
          <Input key={f.q} id="u-q" name="q" type="search" defaultValue={f.q} placeholder={t("searchHint")} aria-label={t("search")} className="max-w-xs" />
          <Button type="submit" size="sm" variant="outline" className="h-8">
            <Search className="size-4" />
            {t("search")}
          </Button>
        </form>
      </div>

      {list.total === 0 ? (
        <p id="list-empty" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          <p id="list-summary" className="text-sm text-muted-foreground">{t("summary", { total: list.total, from, to: from + list.rows.length - 1 })}</p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("name")}</TableHead>
                  <TableHead>{t("loginWith")}</TableHead>
                  <TableHead>{t("roles")}</TableHead>
                  <TableHead>{t("lastLogin")}</TableHead>
                  <TableHead className="text-right">{t("actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.rows.map((u) => {
                  // Who is this login? A staff member, a student or a guardian — link to their page.
                  const who = u.staff
                    ? { name: bn ? (u.staff.nameBn ?? u.staff.nameEn) : u.staff.nameEn, href: `/admin/staff/${u.staff.id}` }
                    : u.student
                      ? { name: `${bn ? u.student.nameBn : u.student.nameEn} (${u.student.studentCode})`, href: `/admin/students/${u.student.id}` }
                      : u.guardian
                        ? { name: u.guardian.name, href: `/admin/guardians/${u.guardian.id}` }
                        : { name: u.email ?? u.phone ?? "—", href: null };
                  const locked = u.lockedUntil && u.lockedUntil > now;
                  const isMe = u.id === me.id;
                  return (
                    <TableRow key={u.id} data-user={u.id} className={u.isActive ? undefined : "text-muted-foreground"}>
                      <TableCell>
                        {who.href ? <Link href={who.href} className="font-medium hover:underline">{who.name}</Link> : <span className="font-medium">{who.name}</span>}
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {isMe && <Badge variant="outline">{t("you")}</Badge>}
                          {!u.isActive && <Badge variant="destructive">{t("off")}</Badge>}
                          {locked && <Badge variant="outline" className="border-amber-500 text-amber-700">{t("locked")}</Badge>}
                          {u.mustChangePassword && u.isActive && <Badge variant="outline">{t("mustChange")}</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{[u.phone, u.email, u.username].filter(Boolean).join(" · ")}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {u.roles.map((r) => (
                            <Badge key={r} variant="outline">{tl.has(`roleNames.${r}`) ? tl(`roleNames.${r}`) : t(`roleNames.${r}`)}</Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {u.lastLoginAt ? format.dateTime(u.lastLoginAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) : t("never")}
                      </TableCell>
                      <TableCell className="text-right">
                        {!isMe && (
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            {u.isActive && (u.hasPassword || !u.roles.every((r) => r === "GUARDIAN")) && <ResetPasswordButton userId={u.id} />}
                            {u.isActive ? (
                              <RowActionButton key="off" action={setUserActiveAction} fields={{ userId: u.id, active: "0" }} label={t("deactivate")} confirmLabel={t("deactivateConfirm")} errors="userErrors" />
                            ) : (
                              <RowActionButton key="on" action={setUserActiveAction} fields={{ userId: u.id, active: "1" }} label={t("activate")} errors="userErrors" variant="outline" />
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {list.pages > 1 && (
            <nav aria-label={t("pages")} className="flex items-center justify-between gap-2">
              {list.page > 1 ? (
                <Link href={href(f, { page: list.page - 1 })} rel="prev" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <ChevronLeft className="size-4" />
                  {t("prev")}
                </Link>
              ) : <span />}
              <span className="text-sm text-muted-foreground">{t("pageOf", { page: list.page, pages: list.pages })}</span>
              {list.page < list.pages ? (
                <Link href={href(f, { page: list.page + 1 })} rel="next" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  {t("next")}
                  <ChevronRight className="size-4" />
                </Link>
              ) : <span />}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
