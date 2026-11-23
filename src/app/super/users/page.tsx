// /super/users?q= — every school at once (T6.15): who is this email, phone, login name or staff
// name? For support calls: shows the school and the roles, with a link to that school's users.
import { Suspense } from "react";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePermission } from "@/server/auth/dal";
import { findUsersEverywhere } from "@/server/super/school-users";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SuperUsersPage({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("superUsers.everywhere");
  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("super.manage");
  const t = await getTranslations("superUsers.everywhere");
  const tu = await getTranslations("usersPage");
  const tl = await getTranslations("staffLogin");
  const format = await getFormatter();
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw ?? "").trim().slice(0, 80);
  const rows = q.length >= 3 ? await findUsersEverywhere(q) : [];
  return (
    <div className="space-y-4">
      <form role="search" action="/super/users" className="flex flex-wrap gap-2">
        <Input key={q} name="q" type="search" defaultValue={q} placeholder={t("placeholder")} aria-label={t("placeholder")} className="max-w-md" />
        <Button type="submit" size="sm" variant="outline" className="h-8">
          <Search className="size-4" />
          {tu("search")}
        </Button>
      </form>
      {q.length > 0 && q.length < 3 && <p className="text-sm text-muted-foreground">{t("short")}</p>}
      {q.length >= 3 && rows.length === 0 && <p id="list-empty" className="rounded-md border p-6 text-center text-sm text-muted-foreground">{tu("empty")}</p>}
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tu("name")}</TableHead>
                <TableHead>{t("school")}</TableHead>
                <TableHead>{tu("loginWith")}</TableHead>
                <TableHead>{tu("roles")}</TableHead>
                <TableHead>{tu("lastLogin")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((u) => {
                const name = u.staff?.nameBn || u.staff?.nameEn || u.student?.nameBn || u.guardian?.name || u.displayName || "—";
                const find = u.email ?? u.phone ?? u.username ?? "";
                return (
                  <TableRow key={u.id} className={u.isActive ? undefined : "text-muted-foreground"}>
                    <TableCell>
                      <span className="font-medium">{name}</span>
                      {!u.isActive && <Badge variant="destructive" className="ml-1">{tu("off")}</Badge>}
                    </TableCell>
                    <TableCell>
                      {u.school && (
                        <Link href={`/super/schools/${u.school.id}/users?status=all&q=${encodeURIComponent(find)}`} className="hover:underline">
                          {u.school.nameBn} <span className="font-mono text-xs text-muted-foreground">({u.school.code})</span>
                        </Link>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{[u.phone, u.email, u.username].filter(Boolean).join(" · ")}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {u.roles.map(({ role: r }) => (
                          <Badge key={r} variant="outline">{tl.has(`roleNames.${r}`) ? tl(`roleNames.${r}`) : tu(`roleNames.${r}`)}</Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">{u.lastLoginAt ? format.dateTime(u.lastLoginAt, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) : tu("never")}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {rows.length === 50 && <p className="text-xs text-muted-foreground">{t("first50")}</p>}
    </div>
  );
}
