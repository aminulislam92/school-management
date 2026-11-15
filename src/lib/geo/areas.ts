// Bangladesh's divisions, districts and upazilas, for address pickers (browser and server).
// The unions and post offices are larger and live on the server (src/server/geo/local.ts),
// fetched per upazila through /api/geo/[upazilaId].
// Data: github.com/nuhil/bangladesh-geocode (MIT License, © 2014 Nuhil Mehdy).
import data from "./bd-areas.json";

export type Area = { id: number; parentId: number; en: string; bn: string };

const rows = (list: (string | number)[][], withParent: boolean): Area[] =>
  list.map((r) => (withParent ? { id: Number(r[0]), parentId: Number(r[1]), en: String(r[2]), bn: String(r[3]) } : { id: Number(r[0]), parentId: 0, en: String(r[1]), bn: String(r[2]) }));

export const DIVISIONS: Area[] = rows(data.divisions, false);
export const DISTRICTS: Area[] = rows(data.districts, true);
/**
 * Upazilas, plus one "city corporation / other thana" per district: the list has the rural
 * upazilas only, so a family in a city (Dhaka's thanas) picks that and writes the area below.
 */
export const CITY_UPAZILA = 9000;
export const UPAZILAS: Area[] = [
  ...rows(data.upazilas, true),
  ...DISTRICTS.map((d) => ({ id: CITY_UPAZILA + d.id, parentId: d.id, en: "City corporation / other thana", bn: "সিটি কর্পোরেশন / অন্য থানা" })),
];
export const isCityUpazila = (id: number) => id > CITY_UPAZILA;

const byId = (list: Area[]) => new Map(list.map((a) => [a.id, a]));
const DIVISION = byId(DIVISIONS);
const DISTRICT = byId(DISTRICTS);
const UPAZILA = byId(UPAZILAS);

export const districtsOf = (divisionId: number) => DISTRICTS.filter((d) => d.parentId === divisionId);
/** The rural ones by name, the city choice last. */
export const upazilasOf = (districtId: number) => UPAZILAS.filter((u) => u.parentId === districtId);
export const areaName = (a: Pick<Area, "en" | "bn"> | undefined, bn: boolean) => (a ? (bn ? a.bn : a.en) : "");

/** Union 0: a pourashava or city ward, not a union. */
export const NOT_UNION = 0;

/** One address: the picked areas and what the family writes. */
export type Place = { division: number; district: number; upazila: number; union: number; village: string; postOffice: string; postCode: string | null };

/** Does the division → district → upazila chain hold together? */
export function checkChain(p: { division: number; district: number; upazila: number }): boolean {
  const dist = DISTRICT.get(p.district);
  const upa = UPAZILA.get(p.upazila);
  return !!DIVISION.get(p.division) && !!dist && dist.parentId === p.division && !!upa && upa.parentId === p.district;
}

export const areasOf = (p: Pick<Place, "division" | "district" | "upazila">) => ({ division: DIVISION.get(p.division), district: DISTRICT.get(p.district), upazila: UPAZILA.get(p.upazila) });

/**
 * The address as one line, the way it is written on a letter: village, post office - code,
 * union, upazila, district. `unionName` comes from the server's list (empty for a ward).
 */
export function placeText(p: Place, unionName: string, bn: boolean): string {
  const a = areasOf(p);
  const po = p.postOffice ? `${bn ? "ডাকঘর" : "P.O."}: ${p.postOffice}${p.postCode ? ` - ${p.postCode}` : ""}` : "";
  const upa = a.upazila && !isCityUpazila(a.upazila.id) ? areaName(a.upazila, bn) : "";
  return [p.village, po, unionName, upa, areaName(a.district, bn)].filter(Boolean).join(", ");
}
