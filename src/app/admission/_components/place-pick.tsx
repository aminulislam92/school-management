"use client";

// One address in the online application: division → district → upazila → union, each list
// narrowed by the one before (the country's own list, so no spelling to guess), then the
// village / road and the post office. Unions and post offices come per upazila from
// /api/geo/[id]; picking a known post office fills its post code.
// The selects stay uncontrolled (defaultValue + onChange, see CLAUDE.md "Forms"); a list
// that changes is re-mounted with a new key so it starts empty.
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { areaName, DIVISIONS, districtsOf, isCityUpazila, NOT_UNION, upazilasOf } from "@/lib/geo/areas";
import { field, label } from "./site-form";

type Local = { unions: [number, string, string][]; postOffices: [string, string][] };
const loaded = new Map<number, Local>(); // per page: going back and forth doesn't fetch again

/**
 * `prefix`: put before the field names ("student." in the office's form → student.present.division);
 * `look`: the input and label classes of the page it sits in (the school's site by default).
 */
export function PlacePick({
  side,
  values,
  errors,
  prefix = "",
  look = { field, label },
}: {
  side: "present" | "permanent";
  values: Record<string, string | string[]>;
  errors: Record<string, string>;
  prefix?: string;
  look?: { field: string; label: string };
}) {
  const t = useTranslations("apply");
  const bn = useLocale() === "bn";
  const k = (part: string) => `${prefix}${side}.${part}`;
  const v = (part: string) => [values[k(part)] ?? ""].flat()[0] ?? "";
  const num = (part: string) => Number(v(part)) || 0;
  const [division, setDivision] = useState(num("division"));
  const [district, setDistrict] = useState(num("district"));
  const [upazila, setUpazila] = useState(num("upazila"));
  const [, setFetched] = useState(0); // a list came: draw again
  const postCode = useRef<HTMLInputElement>(null);

  const city = isCityUpazila(upazila);
  useEffect(() => {
    if (!upazila || city || loaded.has(upazila)) return;
    let live = true;
    fetch(`/api/geo/${upazila}`)
      .then((r) => (r.ok ? (r.json() as Promise<Local>) : null))
      .then((d) => {
        if (!d) return;
        loaded.set(upazila, d);
        if (live) setFetched((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [upazila, city]);
  const here: Local | null = !upazila ? null : city ? { unions: [], postOffices: [] } : (loaded.get(upazila) ?? null);

  const err = (part: string) => errors[k(part)] && <p className="mt-1 text-sm text-[#B42318]" role="alert" data-error={k(part)}>{t(`errors.${errors[k(part)]}`)}</p>;
  const select = (part: string, list: { id: number; name: string }[], key: string, onPick?: (id: number) => void, first?: string) => (
    <div>
      <label htmlFor={k(part)} className={look.label}>{t(`place.${part}`)}</label>
      <select
        key={key} id={k(part)} name={k(part)} defaultValue={v(part)} aria-invalid={!!errors[k(part)]} className={look.field}
        disabled={list.length === 0} onChange={(e) => onPick?.(Number(e.target.value) || 0)}
      >
        <option value="">{first ?? t("pick")}</option>
        {list.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      {err(part)}
    </div>
  );
  const text = (part: string, opts: { max: number; list?: string; inputMode?: "numeric"; placeholder?: string; ref?: React.Ref<HTMLInputElement>; onChange?: (v: string) => void }) => (
    <div>
      <label htmlFor={k(part)} className={look.label}>{t(`place.${part}`)}</label>
      <input
        ref={opts.ref} id={k(part)} name={k(part)} defaultValue={v(part)} maxLength={opts.max} list={opts.list} inputMode={opts.inputMode} placeholder={opts.placeholder}
        autoComplete="off" aria-invalid={!!errors[k(part)]} className={look.field} onChange={(e) => opts.onChange?.(e.target.value)}
      />
      {err(part)}
    </div>
  );

  const named = (list: { id: number; en: string; bn: string }[]) => list.map((a) => ({ id: a.id, name: areaName(a, bn) }));
  const unions = here ? [...here.unions.map(([id, en, b]) => ({ id, name: bn ? b : en })), { id: NOT_UNION, name: t("place.ward") }] : [];
  const offices = here?.postOffices ?? [];
  return (
    <div className="grid gap-4 sm:grid-cols-4" data-place={side}>
      {select("division", named(DIVISIONS), "division", (id) => { setDivision(id); setDistrict(0); setUpazila(0); })}
      {select("district", division ? named(districtsOf(division)) : [], `district-${division}`, (id) => { setDistrict(id); setUpazila(0); }, division ? undefined : t("place.divisionFirst"))}
      {select("upazila", district ? named(upazilasOf(district)) : [], `upazila-${district}`, setUpazila, district ? undefined : t("place.districtFirst"))}
      {select("union", unions, `union-${upazila}-${here ? "on" : "off"}`, undefined, upazila ? (here ? undefined : t("place.loading")) : t("place.upazilaFirst"))}
      <div className="sm:col-span-2">{text("village", { max: 120, placeholder: t("place.villageHint") })}</div>
      {text("postOffice", {
        max: 60, list: offices.length ? `${prefix}${side}-offices` : undefined,
        onChange: (v) => {
          const hit = offices.find(([name]) => name.toLowerCase() === v.trim().toLowerCase());
          if (hit && postCode.current && !postCode.current.value) postCode.current.value = hit[1];
        },
      })}
      {text("postCode", { max: 4, inputMode: "numeric", ref: postCode, placeholder: "2000" })}
      {offices.length > 0 && (
        <datalist id={`${prefix}${side}-offices`}>
          {offices.map(([name, code]) => <option key={`${name}-${code}`} value={name}>{code}</option>)}
        </datalist>
      )}
    </div>
  );
}
