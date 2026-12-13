// npm run test:db — the committee demo: nine members in order through the real rules (audited),
// the headmaster's name from the school's staff, only the president's phone on the website; a
// school that already has members is left alone.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { publicCommittee } from "@/server/school/committee";
import { fillCommitteeDemo } from "./committee-demo";

const run = Date.now().toString(36);
let S: number;
let admin: number;

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `cd-${run}`, nameBn: "কমিটি ডেমো", nameEn: "Committee Demo", levels: [], district: "মাদারীপুর", upazila: "রাজৈর" } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `cd-${run}@x.test` } })).id;
  await db.staff.create({ data: { schoolId: S, nameBn: "রফিকুল ইসলাম", nameEn: "Rafiqul Islam", designation: "প্রধান শিক্ষক", phone: "01800000001" } });
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.committeeMember.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
});

describe("the committee demo", () => {
  it("nine members in order, audited; the head from the staff; one phone shown; once only", async () => {
    expect(await fillCommitteeDemo(S, admin)).toEqual({ members: 9, skipped: false });
    const c = await publicCommittee(forSchool(S));
    expect(c.members.map((m) => m.post).slice(0, 3)).toEqual(["সভাপতি", "সহ-সভাপতি", "সদস্য সচিব (প্রধান শিক্ষক)"]);
    expect(c.members[2].name).toBe("রফিকুল ইসলাম");
    expect(c.members.filter((m) => m.phone).map((m) => m.post)).toEqual(["সভাপতি"]);
    expect(c.members[0].presentAddress).toBe("গ্রাম: পূর্বপাড়া, রাজৈর, মাদারীপুর");
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "CommitteeMember", action: "CREATE" } })).toBe(9);
    expect(await fillCommitteeDemo(S, admin)).toEqual({ members: 0, skipped: true });
    expect(await db.committeeMember.count({ where: { schoolId: S } })).toBe(9);
  });
});
