"use client";

// The subject list's filters: class (required), then its sections, its groups (a class with
// groups), and a student by name, ID or roll. A plain GET form; picking another class empties
// the section and group lists (re-mounted with a new key, uncontrolled — CLAUDE.md "Forms").
import { useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Named = { nameBn: string; nameEn: string };
const selectClass =
  "h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function FilterBar({
  classes,
  sections,
  groups,
  values,
}: {
  classes: (Named & { id: number; hasGroups: boolean })[];
  sections: { id: number; name: string; classId: number; students: number }[];
  groups: (Named & { id: number })[];
  values: { classId: number | null; sectionId: number | null; groupId: number | null; q: string };
}) {
  const t = useTranslations("subjectList");
  const bn = useLocale() === "bn";
  const format = useFormatter();
  const name = (x: Named) => (bn ? x.nameBn : x.nameEn);
  const [classId, setClassId] = useState(values.classId ? String(values.classId) : "");
  const cls = classes.find((c) => String(c.id) === classId);
  const own = sections.filter((s) => String(s.classId) === classId);
  const keep = classId === String(values.classId ?? "");
  return (
    <form className="flex flex-wrap items-end gap-2 print:hidden" id="subject-filters">
      <label className="space-y-1 text-sm font-medium">
        <span className="block">{t("class")}</span>
        <select name="class" defaultValue={classId} onChange={(e) => setClassId(e.target.value)} className={selectClass} id="f-class" required>
          <option value="" disabled>{t("pickClass")}</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-sm font-medium">
        <span className="block">{t("section")}</span>
        <select key={`s-${classId}`} name="section" defaultValue={keep && values.sectionId ? String(values.sectionId) : ""} className={selectClass} id="f-section" disabled={!classId}>
          <option value="">{t("allSections")}</option>
          {own.map((s) => <option key={s.id} value={s.id}>{s.name} ({format.number(s.students)})</option>)}
        </select>
      </label>
      {cls?.hasGroups && (
        <label className="space-y-1 text-sm font-medium">
          <span className="block">{t("group")}</span>
          <select key={`g-${classId}`} name="group" defaultValue={keep && values.groupId ? String(values.groupId) : ""} className={selectClass} id="f-group">
            <option value="">{t("allGroups")}</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{name(g)}</option>)}
          </select>
        </label>
      )}
      <label className="space-y-1 text-sm font-medium">
        <span className="block">{t("studentSearch")}</span>
        <Input name="q" defaultValue={values.q} placeholder={t("studentSearchHint")} className="w-56" id="f-q" maxLength={60} />
      </label>
      <Button type="submit" variant="secondary" disabled={!classId} id="f-show"><Search className="size-4" />{t("show")}</Button>
    </form>
  );
}
