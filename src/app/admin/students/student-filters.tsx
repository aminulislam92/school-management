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
};
export type FilterValues = { sessionId: string; classId: string; sectionId: string; status: string; q: string };

const STATUSES = ["ACTIVE", "LEFT", "DROPOUT", "GRADUATED", "ALL"] as const;

export function StudentFilters({ options, values }: { options: FilterOptions; values: FilterValues }) {
  const t = useTranslations("studentsPage.filters");
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const section = useRef<HTMLSelectElement>(null);
  const [classId, setClassId] = useState(values.classId);
  const [pending, startTransition] = useTransition();


  // Only the filled-in filters go into the address; a new filter always starts at page 1.
  function apply() {
    const data = new FormData(form.current!);
    const sp = new URLSearchParams();
    for (const key of ["sessionId", "classId", "sectionId", "status", "q"] as const) {
      const v = String(data.get(key) ?? "").trim();
      if (v && !(key === "status" && v === "ACTIVE")) sp.set(key, v);
    }
    const s = sp.toString();
    startTransition(() => router.push(s ? `/admin/students?${s}` : "/admin/students"));
  }

  const sections = options.sections.filter((s) => !classId || String(s.classId) === classId);
  const filtered = values.sessionId || values.classId || values.sectionId || values.status !== "ACTIVE" || values.q;

  return (
    <form
      ref={form}
      role="search"
      className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.6fr)_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
    >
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
      <label className="space-y-1 text-xs text-muted-foreground">
        {t("status")}
        <select id="f-status" name="status" defaultValue={values.status} className={selectClass} onChange={apply}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{t(`statuses.${s}`)}</option>
          ))}
        </select>
      </label>
      <label className="space-y-1 text-xs text-muted-foreground">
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
    </form>
  );
}
