import { describe, expect, it } from "vitest";
import { dateProblems } from "@/server/staff/profile-schema";
import { ymdOf } from "@/lib/dates";
import { random } from "./import-demo";
import { demoProfile } from "./staff-demo";

const TODAY = "2026-11-21";
const day = (d: Date | null) => (d ? ymdOf(d) : null);

describe("demo staff profiles (T11.6)", () => {
  it("pass the profile's own date rules; teachers' fields only for teachers; the same seed, the same people", () => {
    const people = Array.from({ length: 60 }, (_, i) => ({
      id: i + 1, nameBn: i % 3 ? "রহিমা খাতুন" : "প্রদীপ সরকার", nameEn: i % 3 ? "Rahima Khatun" : "Prodip Sarkar",
      category: i % 4 ? ("TEACHER" as const) : ("STAFF" as const), joiningDate: i % 2 ? new Date(`20${10 + (i % 15)}-03-01T00:00:00Z`) : null,
    }));
    const r = random(7);
    for (const p of people) {
      const d = demoProfile(r, p, TODAY, [11, 12]);
      const x = d.data;
      const joining = day(p.joiningDate);
      expect([p.id, dateProblems({ dateOfBirth: day(x.dateOfBirth), firstJoiningDate: day(x.firstJoiningDate), joiningDate: joining, mpoDate: day(x.mpoDate), retirementDate: null, ntrcaYear: x.ntrcaYear }, TODAY)]).toEqual([p.id, {}]);
      if (p.category === "STAFF") expect([x.mpo, x.mainSubjectId, x.ntrcaRegNo]).toEqual([false, null, null]);
      expect(d.educations.every((e) => e.year < 2026)).toBe(true);
      expect(d.trainings.every((t) => ymdOf(t.fromDate) <= TODAY && ymdOf(t.fromDate) >= day(x.firstJoiningDate)!.slice(0, 4))).toBe(true);
    }
    expect(people.slice(0, 3).map((p) => demoProfile(random(3), p, TODAY, [11]).data.fatherName)).toEqual(people.slice(0, 3).map((p) => demoProfile(random(3), p, TODAY, [11]).data.fatherName));
    expect(demoProfile(random(1), people[1], TODAY, []).data.gender).toBe("FEMALE");
    expect(demoProfile(random(1), people[0], TODAY, []).data.religion).toBe("HINDU");
  });
});
