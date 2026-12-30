"use client";

// T2.23: the students of one class in one session, ticked to move to another session. A student
// who can't move shows why, and has no box.
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SessionFixRow } from "@/server/students/session-correction";
import type { SessionFixState } from "@/server/students/session-fix-actions";

export function SessionFixForm({ rows, bn, to, action }: { rows: SessionFixRow[]; bn: boolean; to: string; action: (prev: SessionFixState, formData: FormData) => Promise<SessionFixState> }) {
  const t = useTranslations("sessionFix");
  const [state, formAction, pending] = useActionState(action, {});
  const movable = rows.filter((r) => !r.problem);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const all = movable.length > 0 && picked.size === movable.length;
  const toggle = (id: number) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <form action={formAction} className="space-y-3" id="session-fix-form" onSubmit={(e) => { if (!confirm(t("confirm", { n: picked.size, session: to }))) e.preventDefault(); }}>
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <input type="checkbox" aria-label={t("pickAll")} className="size-4 accent-primary" checked={all} disabled={!movable.length} onChange={() => setPicked(all ? new Set() : new Set(movable.map((r) => r.enrollmentId)))} id="session-fix-all" />
              </TableHead>
              <TableHead>{t("student")}</TableHead>
              <TableHead>{t("section")}</TableHead>
              <TableHead>{t("roll")}</TableHead>
              <TableHead>{t("state")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.enrollmentId} data-enrollment={r.enrollmentId} data-problem={r.problem ?? "none"}>
                <TableCell>
                  {!r.problem && <input type="checkbox" name="e" value={r.enrollmentId} className="size-4 accent-primary" checked={picked.has(r.enrollmentId)} onChange={() => toggle(r.enrollmentId)} aria-label={bn ? r.nameBn : r.nameEn} />}
                </TableCell>
                <TableCell>
                  <span className="font-medium">{bn ? r.nameBn : r.nameEn}</span>
                  <span className="block text-xs text-muted-foreground">{r.studentCode}</span>
                </TableCell>
                <TableCell>{r.section}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">
                  {r.newRoll === null || r.newRoll === r.roll ? t("rollN", { n: r.roll }) : (
                    <span className="inline-flex items-center gap-1">{t("rollN", { n: r.roll })} <ArrowRight className="size-3" /> <b>{t("rollN", { n: r.newRoll })}</b></span>
                  )}
                </TableCell>
                <TableCell className="text-sm">
                  {r.problem === "already" && <span className="text-muted-foreground">{t("already", { session: to })}</span>}
                  {r.problem === "blocked" && (
                    <span className="text-destructive">{t("blocked", { list: Object.entries(r.blocks).map(([k, n]) => t(`blocks.${k}`, { n })).join(", ") })}</span>
                  )}
                  {!r.problem && <span className="text-emerald-700 dark:text-emerald-400">{r.bills ? t("readyBills", { n: r.bills }) : t("ready")}</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {state.error && <p role="alert" className="text-sm text-destructive">{t(`errors.${state.error}`)}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || picked.size === 0} id="session-fix-move">
          {pending ? t("moving") : t("move", { n: picked.size, session: to })}
        </Button>
        <span className="text-xs text-muted-foreground">{t("rollNote")}</span>
      </div>
    </form>
  );
}
