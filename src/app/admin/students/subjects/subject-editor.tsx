"use client";

// Fixing a section's subjects in one go: per student the group (a mixed section), a tick for each
// elective of their group, and which of the ticked is the 4th. A row turns red the moment it breaks
// the class's rule (the same check as the server: services/electives.ts) and yellow when changed.
// "Save" sends only the changed rows; the server checks each again and says which it refused.
// The inputs live outside the <form> (only a hidden JSON goes in it), so the form's reset after
// saving can't jump them back (CLAUDE.md "Forms").
import { useActionState, useMemo, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import type { SubjectEditState } from "@/server/students/subject-actions";
import { canTick, checkElectives, fourthChoices, ruleFor } from "@/server/services/electives";

type Named = { nameBn: string; nameEn: string };
type Column = Named & { key: number; code: string; fourthOnly: boolean; groups: (number | null)[]; needs: number | null };
type Student = Named & { enrollmentId: number; roll: number; section: string; sectionGroupId: number | null; studentCode: string; groupId: number | null; electiveKeys: number[]; fourthKey: number | null };
type Row = { groupId: number | null; electives: number[]; fourth: number | null };

const selectClass = "h-7 rounded-md border border-input bg-transparent px-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

export function SubjectEditor({
  action,
  columns,
  groups,
  rules,
  students,
  showSection = false,
}: {
  action: (prev: SubjectEditState, f: FormData) => Promise<SubjectEditState>;
  columns: Column[];
  groups: (Named & { id: number })[];
  rules: { groupId: number | null; pick: number; fourthRequired: boolean }[];
  students: Student[];
  showSection?: boolean;
}) {
  const t = useTranslations("subjectList");
  const te = useTranslations("admission.errors");
  const bn = useLocale() === "bn";
  const format = useFormatter();
  const name = (x: Named) => (bn ? x.nameBn : x.nameEn);
  const start = useMemo(() => new Map(students.map((s) => [s.enrollmentId, { groupId: s.groupId, electives: s.electiveKeys, fourth: s.fourthKey } as Row])), [students]);
  const [rows, setRows] = useState(start);
  const [state, formAction, pending] = useActionState(action, {});

  const same = (a: Row, b: Row) => a.groupId === b.groupId && a.fourth === b.fourth && [...a.electives].sort().join() === [...b.electives].sort().join();
  const changed = students.filter((s) => !same(rows.get(s.enrollmentId)!, start.get(s.enrollmentId)!));
  const offeredTo = (c: Column, groupId: number | null) => c.groups.includes(null) || (groupId !== null && c.groups.includes(groupId));
  const offeredFor = (r: Row) => columns.filter((c) => offeredTo(c, r.groupId)).map((c) => ({ id: c.key, fourthOnly: c.fourthOnly, needs: c.needs }));
  // live limits: an unticked subject that can't join (the rule's number, or no valid way to finish)
  const blocked = (r: Row, key: number) => !r.electives.includes(key) && !canTick(r.electives, key, offeredFor(r), ruleFor(rules, r.groupId));
  const problem = (r: Row) => {
    const offered = columns.filter((c) => offeredTo(c, r.groupId));
    if (offered.length === 0) return null;
    const w = checkElectives(r.electives, r.fourth, offered.map((c) => ({ id: c.key, fourthOnly: c.fourthOnly, needs: c.needs })), ruleFor(rules, r.groupId));
    if (!w) return null;
    const col = w.subjectId ? columns.find((c) => c.key === w.subjectId) : undefined;
    const subject = col ? `${col.code} ${name(col)}` : "";
    return t(`problems.${w.code}`, { n: w.n ?? 0, subject });
  };
  const set = (id: number, f: (r: Row) => Row) => setRows((m) => new Map(m).set(id, f(m.get(id)!)));
  const toggle = (id: number, key: number, on: boolean) =>
    set(id, (r) => {
      const electives = on ? [...r.electives, key] : r.electives.filter((k) => k !== key);
      // a 4th-only subject ticked is the 4th; an unticked 4th is no longer the 4th
      const col = columns.find((c) => c.key === key);
      const fourth = on && col?.fourthOnly ? key : !on && r.fourth === key ? null : r.fourth;
      return { ...r, electives, fourth };
    });
  const setGroup = (id: number, groupId: number | null) =>
    set(id, (r) => ({ groupId, electives: r.electives.filter((k) => offeredTo(columns.find((c) => c.key === k)!, groupId)), fourth: r.fourth !== null && offeredTo(columns.find((c) => c.key === r.fourth)!, groupId) ? r.fourth : null }));

  const payload = JSON.stringify(changed.map((s) => ({ enrollmentId: s.enrollmentId, ...rows.get(s.enrollmentId)! })));
  const refused = state.errors ?? {};
  const errText = (code: string) => {
    const [key, arg] = code.split(":");
    return te.has(key) ? te(key, { n: arg && /^\d+$/.test(arg) ? Number(arg) : 0, code: arg ?? "" }) : key;
  };

  return (
    <div className="space-y-3" id="subject-editor">
      <p className="text-sm text-muted-foreground">{t("editHint")}</p>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr className="align-bottom">
              {showSection && <th className="px-2 py-2 text-left font-medium">{t("section")}</th>}
              <th className="px-2 py-2 text-right font-medium">{t("roll")}</th>
              <th className="px-2 py-2 text-left font-medium">{t("student")}</th>
              {groups.length > 0 && <th className="px-2 py-2 text-left font-medium">{t("group")}</th>}
              {columns.map((c) => (
                <th key={c.key} className="bg-sky-50 px-1.5 py-2 text-center text-xs font-medium dark:bg-sky-950" title={`${c.code} ${name(c)}`}>
                  <span className="block font-mono text-muted-foreground">{c.code}</span>
                  <span className="block max-w-20 leading-tight">{name(c)}</span>
                  {c.fourthOnly && <span className="block text-[10px] text-muted-foreground">({t("fourthOnlyShort")})</span>}
                </th>
              ))}
              <th className="px-2 py-2 text-left text-xs font-medium">{t("fourthCol")}</th>
              <th className="px-2 py-2 text-left text-xs font-medium">{t("problemsTitle")}</th>
            </tr>
          </thead>
          <tbody>
            {students.map((s) => {
              const r = rows.get(s.enrollmentId)!;
              const wrong = problem(r);
              const dirty = !same(r, start.get(s.enrollmentId)!);
              const serverSaid = refused[s.enrollmentId];
              return (
                <tr key={s.enrollmentId} className={cn("border-t", wrong || serverSaid ? "bg-red-50 dark:bg-red-950/40" : dirty && "bg-amber-50 dark:bg-amber-950/40")} data-edit-row={s.studentCode}>
                  {showSection && <td className="px-2 py-1">{s.section}</td>}
                  <td className="px-2 py-1 text-right tabular-nums">{format.number(s.roll)}</td>
                  <td className="px-2 py-1">{name(s)}</td>
                  {groups.length > 0 && (
                    <td className="px-2 py-1">
                      {/* a group's own section fixes the group */}
                      <select value={r.groupId ?? ""} disabled={s.sectionGroupId !== null} onChange={(e) => setGroup(s.enrollmentId, e.target.value ? Number(e.target.value) : null)} className={selectClass} aria-label={`${name(s)} ${t("group")}`} data-group={s.studentCode}>
                        <option value="">—</option>
                        {groups.map((g) => <option key={g.id} value={g.id}>{name(g)}</option>)}
                      </select>
                    </td>
                  )}
                  {columns.map((c) => (
                    <td key={c.key} className="bg-sky-50/60 px-1.5 py-1 text-center dark:bg-sky-950/40">
                      {offeredTo(c, r.groupId) ? (
                        <input
                          type="checkbox"
                          checked={r.electives.includes(c.key)}
                          disabled={blocked(r, c.key)}
                          onChange={(e) => toggle(s.enrollmentId, c.key, e.target.checked)}
                          className="size-4 accent-primary disabled:opacity-30"
                          aria-label={`${name(s)} ${c.code}`}
                          data-tick={`${s.studentCode}:${c.code}`}
                        />
                      ) : (
                        <span className="text-muted-foreground">·</span>
                      )}
                    </td>
                  ))}
                  <td className="px-2 py-1">
                    <select
                      value={r.fourth ?? ""}
                      onChange={(e) => set(s.enrollmentId, (x) => ({ ...x, fourth: e.target.value ? Number(e.target.value) : null }))}
                      className={selectClass}
                      disabled={r.electives.length === 0}
                      aria-label={`${name(s)} ${t("fourthCol")}`}
                      data-fourth={s.studentCode}
                    >
                      <option value="">—</option>
                      {r.electives.map((k) => {
                        const c = columns.find((x) => x.key === k)!;
                        // only a subject that can be the 4th (the one already set stays selectable)
                        return <option key={k} value={k} disabled={k !== r.fourth && !fourthChoices(r.electives, offeredFor(r)).includes(k)}>{c.code} {name(c)}</option>;
                      })}
                    </select>
                  </td>
                  <td className="px-2 py-1 text-xs text-destructive">{serverSaid ? errText(serverSaid) : wrong}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <form action={formAction} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="changes" value={payload} />
        <Button type="submit" disabled={pending || changed.length === 0} id="subjects-save">
          {pending ? t("saving") : t("saveN", { n: changed.length })}
        </Button>
        {state.saved !== undefined && (
          <span role="status" className="text-sm text-emerald-700 dark:text-emerald-400" id="subjects-saved">
            {t("savedN", { n: state.saved })}
            {Object.keys(refused).length > 0 && <span className="ml-2 text-destructive">{t("refusedN", { n: Object.keys(refused).length })}</span>}
          </span>
        )}
      </form>
    </div>
  );
}
