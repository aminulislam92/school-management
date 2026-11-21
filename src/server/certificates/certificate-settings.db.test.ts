// npm run test:db — a school's own certificate wording (T13.7): the prefix numbers the next
// certificate (the count goes on), the sentences are copied into it (a later change doesn't touch
// it), an unchanged save writes no audit entry, and another school sees none of it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { certificateSettings, saveCertificateKind, saveLetterhead } from "./certificate-settings";
import { certificateKindInput, LetterheadInput } from "./certificate-text";
import { issueStaffCertificate } from "./staff-certificate";
import { StaffCertificateInput } from "./staff-certificate-schema";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let staff: number;
const sdb = () => forSchool(S);
const now = new Date("2026-06-10T06:00:00Z");
const service = () => issueStaffCertificate(sdb(), S, staff, StaffCertificateInput.parse({ kind: "STAFF_SERVICE" }), actor, now);
const kindInput = (prefix: string, bn: string) => certificateKindInput("STAFF_SERVICE").parse({ prefix, texts: { text: { bn, en: "" } } });
const audits = () => db.auditLog.count({ where: { schoolId: S, entity: "CertificateSetting" } });

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `cs-${run}`, nameBn: "সেটিং স্কুল", nameEn: "CS School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `cs2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `cs-${run}@x.test` } })).id;
  staff = (await db.staff.create({ data: { schoolId: S, phone: "01700000009", nameEn: "Md. Karim", designation: "সহকারী শিক্ষক", joiningDate: new Date("2015-01-01") } })).id;
});

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.certificate.deleteMany({ where });
    await db.certificateSetting.deleteMany({ where });
    await db.certificateLetterhead.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.staff.deleteMany({ where });
    await db.user.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
});

describe("certificate settings (T13.7)", () => {
  it("the default first; then the school's prefix and sentence, kept with the certificate", async () => {
    expect(await service()).toMatchObject({ ok: true, number: "SRV/2026/0001" });
    await saveCertificateKind(sdb(), S, "STAFF_SERVICE", kindInput("cert", "প্রত্যয়ন করা হলো যে {name} এখানে {designation}।"), actor);
    const r = await service();
    expect(r).toMatchObject({ ok: true, number: "CERT/2026/0002" }); // the count goes on
    const c = await db.certificate.findUniqueOrThrow({ where: { id: r.ok ? r.id : 0 } });
    expect(c.data).toMatchObject({ customText: { text: { bn: "প্রত্যয়ন করা হলো যে {name} এখানে {designation}।" } } });
    // a later change leaves it as given
    await saveCertificateKind(sdb(), S, "STAFF_SERVICE", kindInput("", ""), actor);
    expect((await db.certificate.findUniqueOrThrow({ where: { id: c.id } })).data).toMatchObject({ customText: { text: { bn: "প্রত্যয়ন করা হলো যে {name} এখানে {designation}।" } } });
    const back = await service();
    expect(back).toMatchObject({ ok: true, number: "SRV/2026/0003" });
    expect((await db.certificate.findUniqueOrThrow({ where: { id: back.ok ? back.id : 0 } })).data).not.toHaveProperty("customText");
  });

  it("saving the same again writes no audit entry; the letterhead is kept; another school sees nothing", async () => {
    const before = await audits();
    await saveCertificateKind(sdb(), S, "STAFF_SERVICE", kindInput("", ""), actor);
    expect(await audits()).toBe(before);
    await saveLetterhead(sdb(), S, LetterheadInput.parse({ noteBn: "স্থাপিত: ১৯৬৮", signerBn: "অধ্যক্ষ" }), actor);
    const mine = await certificateSettings(sdb());
    expect(mine.letterhead).toEqual({ noteBn: "স্থাপিত: ১৯৬৮", noteEn: null, signerBn: "অধ্যক্ষ", signerEn: null });
    expect(mine.byKind.get("STAFF_SERVICE")).toEqual({ prefix: null, texts: {} });
    const theirs = await certificateSettings(forSchool(other));
    expect([theirs.byKind.size, theirs.letterhead.signerBn]).toEqual([0, null]);
  });
});
