// A student's two addresses as they are saved: picked from the list → checked down to the union
// and written as one line (presentAddress / permanentAddress, what papers print); not picked →
// the line as typed (older students, and a school that writes addresses by hand).
import "server-only";
import { Prisma } from "@prisma/client";
import { placeLine, placeOk } from "@/server/geo/local";
import type { StudentInput } from "./admission-schema";

type Saved = { presentAddress: string | null; permanentAddress: string | null; presentPlace: Prisma.InputJsonValue | typeof Prisma.DbNull; permanentPlace: Prisma.InputJsonValue | typeof Prisma.DbNull };

export function studentPlaces(s: Pick<StudentInput, "present" | "permanent" | "presentAddress" | "permanentAddress">): { ok: true; data: Saved } | { ok: false; field: string; code: string } {
  if (s.present && !placeOk(s.present)) return { ok: false, field: "student.present.union", code: "union" };
  if (s.permanent && s.permanent !== s.present && !placeOk(s.permanent)) return { ok: false, field: "student.permanent.union", code: "union" };
  return {
    ok: true,
    data: {
      presentAddress: s.present ? placeLine(s.present) : s.presentAddress,
      permanentAddress: s.permanent ? placeLine(s.permanent) : s.permanentAddress,
      presentPlace: s.present ?? Prisma.DbNull,
      permanentPlace: s.permanent ?? Prisma.DbNull,
    },
  };
}
