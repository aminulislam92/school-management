// /super/schools/[id]/users — the super admin and one school's logins (T6.15): find them, switch
// off/on, log out everywhere, a temporary password, the login's email/phone, the admin role, a new
// admin. The sensitive ones need the password again (10 minutes). The school's admins are told.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft, Search } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/dal";
import { STAFF_ROLES } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { reauthUntil } from "@/server/super/reauth";
import { superAddAdminAction, superEditLoginAction, superLogoutUserAction, superReauthAction, superResetPasswordAction, superSetAdminAction, superSetUserActiveAction } from "@/server/super/school-users-actions";
import { listUsers, parseUserFilter, USER_KINDS, USER_STATUSES, USERS_PAGE_SIZE, type UserFilter } from "@/server/users/users";
import { RowActionButton } from "@/app/admin/academic/_components/row-action-button";
import { ResetPasswordButton } from "@/app/admin/users/reset-password-button";
import { AddAdminForm, EditLoginForm, ReauthBox } from "./user-forms";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function SchoolUsersPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full max-w-6xl" />}>
      <Users params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function hrefFor(base: string, f: UserFilter, change: Partial<UserFilter>) {
  const n = { ...f, ...change };
  const sp = new URLSearchParams();
  if (n.kind !== "all") sp.set("kind", n.kind);
  if (n.status !== "active") sp.set("status", n.status);
  if (n.q) sp.set("q", n.q);
  if (n.page > 1) sp.set("page", String(n.page));
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

async function Users({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const me = await requirePermission("super.manage");
  await connection();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const school = await db.school.findUnique({ where: { id }, select: { id: true, nameBn: true, code: true } });
  if (!school) notFound();
  const t = await getTranslations("superUsers");
  const tu = await getTranslations("usersPage");
  const tl = await getTranslations("staffLogin");
  const format = await getFormatter();
  const f = parseUserFilter(await searchParams);
  const list = await listUsers(forSchool(id), f);
  const until = await reauthUntil(me.id);
  const base = `/super/schools/${id}/users`;
  const now = new Date();
  const from = (list.page - 1) * USERS_PAGE_SIZE + 1;
  const fields = { schoolId: id };

  return (
    <div className="max-w-6xl space-y-5">
      <div className="space-y-1">
        <Link href={`/super/schools/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
          <ArrowLeft className="size-4" />
          {school.nameBn}
        </Link>
        <h1 className="text-2xl font-semibold">{t("title", { school: school.nameBn })}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>

      <ReauthBox action={superReauthAction} until={until?.toISOString() ?? null} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("addAdmin.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <AddAdminForm action={superAddAdminAction} schoolId={id} />
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label={tu("kind")} className="flex gap-1 rounded-lg border p-0.5">
          {USER_KINDS.map((k) => (
            <Link key={k} href={hrefFor(base, f, { kind: k, page: 1 })} aria-current={k === f.kind ? "page" : undefined} className={cn("rounded-md px-3 py-1 text-sm", k === f.kind ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {tu(`kinds.${k}`)}
            </Link>
          ))}
        </nav>
        <form role="search" action={base} className="flex flex-1 flex-wrap gap-2">
          {f.kind !== "all" && <input type="hidden" name="kind" value={f.kind} />}
          <select key={f.status} name="status" defaultValue={f.status} aria-label={tu("status")} className="h-8 rounded-lg border bg-transparent px-2.5 text-sm">
            {USER_STATUSES.map((s) => (
              <option key={s} value={s}>{tu(`statuses.${s}`)}</option>
            ))}
          </select>
          <Input key={f.q} name="q" type="search" defaultValue={f.q} placeholder={tu("searchHint")} aria-label={tu("search")} className="max-w-xs" />
          <Button type="submit" size="sm" variant="outline" className="h-8">
            <Search className="size-4" />
            {tu("search")}
          </Button>
        </form>
      </div>

      {list.total === 0 ? (
        <p id="list-empty" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{tu("empty")}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{tu("summary", { total: list.total, from, to: from + list.rows.length - 1 })}</p>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tu("name")}</TableHead>
                  <TableHead>{tu("loginWith")}</TableHead>
                  <TableHead>{tu("roles")}</TableHead>
                  <TableHead>{tu("lastLogin")}</TableHead>
                  <TableHead className="text-right">{tu("actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.rows.map((u) => {
                  const name = u.staff ? (u.staff.nameBn ?? u.staff.nameEn) : u.student ? `${u.student.nameBn} (${u.student.studentCode})` : u.guardian ? u.guardian.name : (u.displayName ?? u.email ?? u.phone ?? "—");
                  const locked = u.lockedUntil && u.lockedUntil > now;
                  const isAdmin = u.roles.includes("ADMIN");
                  const isStaff = u.roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r));
                  const row = { ...fields, userId: u.id };
                  return (
                    <TableRow key={u.id} data-user={u.id} className={u.isActive ? undefined : "text-muted-foreground"}>
                      <TableCell>
                        <span className="font-medium">{name}</span>
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {!u.isActive && <Badge variant="destructive">{tu("off")}</Badge>}
                          {locked && <Badge variant="outline" className="border-amber-500 text-amber-700">{tu("locked")}</Badge>}
                          {u.mustChangePassword && u.isActive && <Badge variant="outline">{tu("mustChange")}</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{[u.phone, u.email, u.username].filter(Boolean).join(" · ")}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {u.roles.map((r) => (
                            <Badge key={r} variant={r === "ADMIN" ? "default" : "outline"}>{tl.has(`roleNames.${r}`) ? tl(`roleNames.${r}`) : tu(`roleNames.${r}`)}</Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">{u.lastLoginAt ? format.dateTime(u.lastLoginAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) : tu("never")}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          {u.isActive && (u.hasPassword || !u.roles.every((r) => r === "GUARDIAN")) && <ResetPasswordButton userId={u.id} action={superResetPasswordAction} fields={fields} />}
                          {u.isActive && <RowActionButton key="out" action={superLogoutUserAction} fields={row} label={t("logout")} confirmLabel={t("logoutConfirm")} errors="userErrors" />}
                          {isStaff && u.isActive && (isAdmin ? (
                            <RowActionButton key="unadmin" action={superSetAdminAction} fields={{ ...row, admin: "0" }} label={t("unadmin")} confirmLabel={t("unadminConfirm")} errors="userErrors" />
                          ) : (
                            <RowActionButton key="admin" action={superSetAdminAction} fields={{ ...row, admin: "1" }} label={t("makeAdmin")} confirmLabel={t("makeAdminConfirm")} errors="userErrors" />
                          ))}
                          {!u.student && <EditLoginForm action={superEditLoginAction} schoolId={id} userId={u.id} saved={{ email: u.email ?? "", phone: u.phone ?? "" }} />}
                          {u.isActive ? (
                            <RowActionButton key="off" action={superSetUserActiveAction} fields={{ ...row, active: "0" }} label={tu("deactivate")} confirmLabel={tu("deactivateConfirm")} errors="userErrors" />
                          ) : (
                            <RowActionButton key="on" action={superSetUserActiveAction} fields={{ ...row, active: "1" }} label={tu("activate")} errors="userErrors" variant="outline" />
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {list.pages > 1 && (
            <nav className="flex items-center gap-2 text-sm">
              {list.page > 1 && <Link href={hrefFor(base, f, { page: list.page - 1 })} className="underline">{tu("prev")}</Link>}
              <span className="text-muted-foreground">{tu("pageOf", { page: list.page, pages: list.pages })}</span>
              {list.page < list.pages && <Link href={hrefFor(base, f, { page: list.page + 1 })} className="underline">{tu("next")}</Link>}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
