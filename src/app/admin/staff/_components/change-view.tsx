// A profile change request (T11.5) as the office and the staff member see it: what it is about, and
// each field before → after, the changed ones marked.
import { getFormatter, getTranslations } from "next-intl/server";
import { cn } from "cn";
import type { Shown } from "@/server/staff/change-requests";
import { resultWords } from "./profile-rows";

export type ChangeLine = { kind: string; op: string; before: Shown | null; after: Shown | null };

export async function changeTitle(c: Pick<ChangeLine, "kind" | "op">) {
  const t = await getTranslations("staffChanges");
  return t(`what.${c.kind}`) + (c.kind === "EDUCATION" || c.kind === "TRAINING" ? ` · ${t(`op.${c.op}`)}` : "");
}

export async function ChangeView({ c }: { c: ChangeLine }) {
  const t = await getTranslations("staffChanges");
  const format = await getFormatter();
  const result = await resultWords();
  const words = (key: string, v: string | null | undefined) => {
    if (!v) return "—";
    if (key === "result") {
      const m = /^([A-Z]+):([^/]*)(?:\/(\d+))?$/.exec(v);
      return m ? result(m[1], m[2], m[3] ? Number(m[3]) : null) : v;
    }
    if (key === "fromDate" || key === "toDate") return format.dateTime(new Date(`${v}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
    if (key === "year" || key === "days") return format.number(Number(v), { useGrouping: false });
    return v;
  };
  const keys = [...new Set([...Object.keys(c.before ?? {}), ...Object.keys(c.after ?? {})])];
  return (
    <table className="w-full text-sm" data-change>
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th className="w-1/4 py-1 pr-2 font-normal" />
          <th className="w-3/8 py-1 pr-2 font-normal">{t("before")}</th>
          <th className="w-3/8 py-1 font-normal">{c.op === "remove" ? t("removed") : t("after")}</th>
        </tr>
      </thead>
      <tbody>
        {keys.map((k) => {
          const b = c.before?.[k] ?? null;
          const a = c.op === "remove" ? null : (c.after?.[k] ?? null);
          const changed = c.op === "remove" || b !== a;
          return (
            <tr key={k} className="border-t align-top" data-field={k} data-changed={changed || undefined}>
              <td className="py-1 pr-2 text-muted-foreground">{t(`k.${k}`)}</td>
              <td className={cn("py-1 pr-2", changed && c.before && "text-muted-foreground line-through")}>{c.op === "add" ? "" : words(k, b)}</td>
              <td className={cn("py-1", changed && "font-medium text-emerald-700 dark:text-emerald-400")}>{c.op === "remove" ? "" : words(k, a)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
