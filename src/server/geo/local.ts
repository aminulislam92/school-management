// Unions and post offices per upazila (the address picker's last two steps), and the
// server's check of a whole address. Data: github.com/nuhil/bangladesh-geocode (MIT).
import "server-only";
import { checkChain, isCityUpazila, NOT_UNION, placeText, type Place } from "@/lib/geo/areas";
import data from "./bd-local.json";

export type Union = { id: number; en: string; bn: string };
export type PostOffice = { name: string; code: string };

const UNIONS = new Map<number, Union[]>();
const UNION = new Map<number, Union & { upazila: number }>();
for (const [id, upazila, en, bn] of data.unions as [number, number, string, string][]) {
  const u = { id, en, bn };
  UNIONS.set(upazila, [...(UNIONS.get(upazila) ?? []), u]);
  UNION.set(id, { ...u, upazila });
}
const POST_OFFICES = new Map<number, PostOffice[]>();
for (const [upazila, name, code] of data.postOffices as [number, string, string][]) {
  POST_OFFICES.set(upazila, [...(POST_OFFICES.get(upazila) ?? []), { name, code }]);
}

export const unionsOf = (upazilaId: number): Union[] => UNIONS.get(upazilaId) ?? [];
export const postOfficesOf = (upazilaId: number): PostOffice[] => POST_OFFICES.get(upazilaId) ?? [];

/** The union's name, "" for a ward (union 0), null when it isn't in that upazila. */
export function unionName(upazilaId: number, unionId: number, bn: boolean): string | null {
  if (unionId === NOT_UNION) return "";
  const u = UNION.get(unionId);
  return u && u.upazila === upazilaId ? (bn ? u.bn : u.en) : null;
}

/** The address holds together: areas inside each other, a union of that upazila (or a ward; a city area has no unions). */
export function placeOk(p: Place): boolean {
  if (!checkChain(p)) return false;
  if (isCityUpazila(p.upazila)) return p.union === NOT_UNION;
  return unionName(p.upazila, p.union, true) !== null;
}

/** The address as one line, in Bangla (what the school's papers print). */
export const placeLine = (p: Place) => placeText(p, unionName(p.upazila, p.union, true) ?? "", true);
