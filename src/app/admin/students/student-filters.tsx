"use client";

// The filter bar. Filters live in the address (?classId=9&q=রহিম), not in React state,
// so a filtered list can be bookmarked, shared, refreshed and "Back"-ed.
// A select change applies at once; the search applies on Enter or the button.
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { LoaderCircle, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

type Option = { id: number; label: string };
export type FilterOptions = {
  sessions: Option[];
  classes: Option[];
  sections: (Option & { classId: number })[];
  /** Only the groups students really are in, with the classes they are in. */
  groups: (Option & { classIds: number[] })[];
};
export type FilterValues = { sessionId: string; classId: string; sectionId: string; groupId: string; gender: string; status: string; q: string };

const STATUSES = ["ACTIVE", "LEFT", "DROPOUT", "GRADUATED", "ALL"] as const;
const GENDERS = ["MALE", "FEMALE", "OTHER"] as const;

export function StudentFilters({ options, values }: { options: FilterOptions; values: FilterValues }) {
  const t = useTranslations("studentsPage.filters");
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const section = useRef<HTMLSelectElement>(null);
  const group = useRef<HTMLSelectElement>(null);
  const [classId, setClassId] = useState(values.classId);
  const [pending, startTransition] = useTransition();


  // Only the filled-in filters go into the address; a new filter always starts at page 1.
  function apply() {
    const data = new FormData(form.current!);
    const sp = new URLSearchParams();
    for (const key of ["sessionId", "classId", "sectionId", "groupId", "gender", "status", "q"] as const) {
      const v = String(data.get(key) ?? "").trim();
      if (v && !(key === "status" && v === "ACTIVE")) sp.set(key, v);
    }
    const s = sp.toString();
    startTransition(() => router.push(s ? `/admin/students?${s}` : "/admin/students"));
  }

  const sections = options.sections.filter((s) => !classId || String(s.classId) === classId);
  // ৬ষ্ঠ শ্রেণি has no groups → no group box; ৯ম শ্রেণি → বিজ্ঞান / মানবিক / ব্যবসায় শিক্ষা
  const groups = options.groups.filter((g) => !classId || g.classIds.includes(Number(classId)));
  const filtered = values.sessionId || values.classId || values.sectionId || values.groupId || values.gender || values.status !== "ACTIVE" || values.q;

  return (
    <form
      ref={form}
      role="search"
      className="space-y-2 rounded-lg border bg-muted/30 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
    >
      {/* the boxes fill the row; with no group box (no groups in this class) the rest simply widen */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]">
        <label className="space-y-1 text-xs text-muted-foreground">
          {t("session")}
          <select id="f-session" name="sessionId" defaultValue={values.sessionId} className={selectClass} onChange={apply}>
            <option value="">{t("currentSession")}</option>
            {options.sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          {t("class")}
          <select
            id="f-class"
            name="classId"
            defaultValue={values.classId}
            className={selectClass}
            onChange={(e) => {
              setClassId(e.target.value);
              if (section.current) section.current.value = ""; // a section of the old class makes no sense
              const next = Number(e.target.value);
              if (group.current && next && !options.groups.some((g) => String(g.id) === group.current!.value && g.classIds.includes(next))) group.current.value = "";
              apply();
            }}
          >
            <option value="">{t("allClasses")}</option>
            {options.classes.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          {t("section")}
          <select ref={section} id="f-section" name="sectionId" defaultValue={values.sectionId} className={selectClass} onChange={apply}>
            <option value="">{t("allSections")}</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        {groups.length > 0 && (
          <label className="space-y-1 text-xs text-muted-foreground">
            {t("group")}
            <select ref={group} id="f-group" name="groupId" defaultValue={values.groupId} className={selectClass} onChange={apply}>
              <option value="">{t("allGroups")}</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>{g.label}</option>
              ))}
            </select>
          </label>
        )}
        <label className="space-y-1 text-xs text-muted-foreground">
          {t("gender")}
          <select id="f-gender" name="gender" defaultValue={values.gender} className={selectClass} onChange={apply}>
            <option value="">{t("allGenders")}</option>
            {GENDERS.map((g) => (
              <option key={g} value={g}>{t(`genders.${g}`)}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          {t("status")}
          <select id="f-status" name="status" defaultValue={values.status} className={selectClass} onChange={apply}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{t(`statuses.${s}`)}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-64 space-y-1 text-xs text-muted-foreground">
          {t("search")}
          <Input id="f-q" name="q" type="search" defaultValue={values.q} placeholder={t("searchHint")} maxLength={60} />
        </label>
        <div className="flex items-end gap-1">
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Search className="size-4" />}
            {t("apply")}
          </Button>
          {filtered && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => startTransition(() => router.push("/admin/students"))}
            >
              <X className="size-4" />
              {t("clear")}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
