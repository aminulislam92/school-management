"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { savePeopleAction } from "@/server/school/website-actions";

export type PersonRow = {
  id: number; name: string; designation: string; photo: string | null;
  category: "TEACHER" | "STAFF"; onWebsite: boolean; sitePhoto: boolean; sitePhone: boolean; siteOrder: number;
};

export function PeopleForm({ rows }: { rows: PersonRow[] }) {
  const t = useTranslations("websiteSettings.people");
  const [state, action, pending] = useActionState(savePeopleAction, { at: 0 } as { saved?: number; at: number });
  // T2.19: changed since the last save? (a change after the save's time) — then a bar stays at the
  // bottom of the screen with the save button, and leaving the page asks first
  const [changedAt, setChangedAt] = useState(0);
  const dirty = changedAt > state.at && !pending;
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);
  if (!rows.length) return <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{t("empty")}</p>;
  const tick = "size-4 accent-[var(--primary)]";
  // every photo box at once (the boxes stay uncontrolled: React's reset after saving keeps working)
  const allPhotos = (on: boolean) => {
    document.querySelectorAll<HTMLInputElement>('#people-form input[name^="photo:"]').forEach((b) => (b.checked = on));
    setChangedAt(Date.now());
  };
  const withPhoto = rows.filter((r) => r.photo).length;
  return (
    <form action={action} className="max-w-5xl space-y-4" id="people-form" onChange={() => setChangedAt(Date.now())}>
      {withPhoto > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button type="button" size="sm" variant="outline" onClick={() => allPhotos(true)} id="photos-all">{t("photosAll", { n: withPhoto })}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => allPhotos(false)} id="photos-none">{t("photosNone")}</Button>
          <span className="text-xs text-muted-foreground">{t("photosHint")}</span>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[46rem] text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-20 px-3 py-2 font-medium">{t("order")}</th>
              <th className="px-3 py-2 font-medium">{t("person")}</th>
              <th className="px-3 py-2 font-medium">{t("group")}</th>
              <th className="px-3 py-2 text-center font-medium">{t("show")}</th>
              <th className="px-3 py-2 text-center font-medium">{t("photo")}</th>
              <th className="px-3 py-2 text-center font-medium">{t("phone")}</th>
            </tr>
          </thead>
          <tbody key={state.at}>
            {rows.map((r) => (
              <tr key={r.id} className="border-t" id={`row-${r.id}`}>
                <td className="px-3 py-2">
                  <input type="hidden" name="id" value={r.id} />
                  <Input name={`order:${r.id}`} defaultValue={r.siteOrder ? String(r.siteOrder) : ""} placeholder="—" inputMode="numeric" maxLength={4} className="h-8 w-16" aria-label={t("orderOf", { name: r.name })} />
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2.5">
                    {r.photo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a small signed photo
                      <img src={r.photo} alt="" className="size-9 rounded-full object-cover" />
                    ) : (
                      <span className="grid size-9 place-items-center rounded-full bg-muted text-xs text-muted-foreground" aria-hidden>{[...r.name][0]}</span>
                    )}
                    <span>
                      <Link href={`/admin/staff/${r.id}`} className="font-medium hover:underline">{r.name}</Link>
                      <span className="block text-xs text-muted-foreground">{r.designation}</span>
                    </span>
                  </div>
                </td>
                <td className="px-3 py-2">
                  <select name={`cat:${r.id}`} defaultValue={r.category} className="h-8 rounded-md border bg-background px-2" aria-label={t("groupOf", { name: r.name })}>
                    <option value="TEACHER">{t("teacher")}</option>
                    <option value="STAFF">{t("staff")}</option>
                  </select>
                </td>
                <td className="px-3 py-2 text-center"><input type="checkbox" name={`web:${r.id}`} defaultChecked={r.onWebsite} className={tick} aria-label={t("showOf", { name: r.name })} /></td>
                <td className="px-3 py-2 text-center">
                  {r.photo ? (
                    <input type="checkbox" name={`photo:${r.id}`} defaultChecked={r.sitePhoto} className={tick} aria-label={t("photoOf", { name: r.name })} />
                  ) : (
                    <span className="text-xs text-muted-foreground" title={t("noPhoto")}>—</span>
                  )}
                </td>
                <td className="px-3 py-2 text-center"><input type="checkbox" name={`phone:${r.id}`} defaultChecked={r.sitePhone} className={tick} aria-label={t("phoneOf", { name: r.name })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{t("orderHint")}</p>
      {/* sticks to the bottom of the screen while there are changes to save (the list can be long) */}
      <div
        id="people-savebar"
        data-dirty={dirty || undefined}
        className={dirty ? "sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-3 rounded-t-lg border border-b-0 bg-background/95 px-3 py-2.5 shadow-[0_-4px_12px_-6px_rgb(0_0_0/0.25)] backdrop-blur" : "flex flex-wrap items-center gap-3"}
      >
        {dirty && <p className="text-sm font-medium text-amber-700 dark:text-amber-400" role="status">{t("unsaved")}</p>}
        <Button type="submit" disabled={pending} id="people-save" className={dirty ? "ms-auto" : undefined}>{pending ? t("saving") : dirty ? t("saveChanges") : t("save")}</Button>
        {state.saved !== undefined && !pending && !dirty && <p className="text-sm text-muted-foreground" role="status">{t("saved", { n: state.saved })}</p>}
      </div>
    </form>
  );
}
