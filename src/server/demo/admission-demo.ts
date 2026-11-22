// Development only (`npm run demo:admission`): an online admission to look at — a published
// circular, open now, for Class One (lottery, age 6–7), Class Six (admission test) and Class Nine
// (test; the group and, where the school set them, the elective and 4th subjects), and, when the
// school has a current college session, a second one for Class Eleven (SSC GPA merit). Made-up
// children apply through the real service (submitApplication: every rule, the photo, numbers);
// about half pay at the office in cash, a few are rejected with a reason, the rest wait; their
// days spread over the last week (the dashboard's chart). Nobody real (names from ./names; phones
// 0131xxxxxxx). A school that already has the demo circular is left alone. Always `sdb`.
import "server-only";
import type { Gender, Religion } from "@prisma/client";
import { toDhakaYmd } from "@/lib/dates";
import { electiveOffer } from "@/server/academic/elective-offer";
import { type FormNeeds, formNeeds, parseApplicationForm, type RawExtras, SSC_BOARDS } from "@/server/admission/admission-schema";
import { TEST_PHOTO } from "@/server/admission/application-fixture";
import { admissionOnline, submitApplication } from "@/server/admission/applications";
import { saveCircular, setCircularPublished } from "@/server/admission/circulars";
import { recordCash, rejectApplication } from "@/server/admission/payments";
import type { SchoolDb } from "@/server/db/school-db";
import { canTick, fourthChoices, type OfferedElective, offerFor } from "@/server/services/electives";
import { random } from "./import-demo";
import { HINDU, MUSLIM, PLACES } from "./names";

export const DEMO_CIRCULAR = "ডেমো ভর্তি বিজ্ঞপ্তি";
const DAY = 86_400_000;
const REJECT_REASONS = ["জন্ম নিবন্ধনের তথ্য মেলেনি", "বয়সের প্রমাণ অস্পষ্ট", "একই শিশুর দুটি আবেদন"];

type Plan = { order: number; seats: number; fee: string; selection: "LOTTERY" | "EXAM" | "MERIT"; age?: [number, number]; apply: number };
const SCHOOL_PLAN: Plan[] = [
  { order: 4, seats: 40, fee: "200.00", selection: "LOTTERY", age: [6, 7], apply: 18 },
  { order: 9, seats: 30, fee: "300.00", selection: "EXAM", apply: 12 },
  { order: 12, seats: 30, fee: "300.00", selection: "EXAM", apply: 16 },
];
const COLLEGE_PLAN: Plan[] = [{ order: 14, seats: 60, fee: "500.00", selection: "MERIT", apply: 12 }];

export type AdmissionDemoResult = { skipped: true } | { skipped: false; closed?: boolean; circulars: { id: number; title: string }[]; applied: number; paid: number; rejected: number; failed: string[] };

export async function fillAdmissionDemo(sdb: SchoolDb, schoolId: number, actorId: number, opts: { seed?: number; now?: Date; scale?: number } = {}): Promise<AdmissionDemoResult> {
  const now = opts.now ?? new Date();
  const r = random(opts.seed ?? 2026);
  if (await sdb.admissionCircular.findFirst({ where: { title: { startsWith: DEMO_CIRCULAR } }, select: { id: true } })) return { skipped: true };
  if (!(await admissionOnline(schoolId, now))) return { skipped: false, closed: true, circulars: [], applied: 0, paid: 0, rejected: 0, failed: [] };

  const today = toDhakaYmd(now);
  const from = toDhakaYmd(new Date(now.getTime() - 7 * DAY));
  const to = toDhakaYmd(new Date(now.getTime() + 14 * DAY));
  const year = Number(today.slice(0, 4));
  const [sessions, classes, groups] = await Promise.all([
    sdb.academicSession.findMany({ where: { isCurrent: true }, select: { id: true, type: true, name: true } }),
    sdb.schoolClass.findMany({ where: { isActive: true }, select: { id: true, order: true, level: true, hasGroups: true, nameBn: true } }),
    sdb.group.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true } }),
  ]);
  const runs = [
    { session: sessions.find((s) => s.type === "SCHOOL"), plan: SCHOOL_PLAN, title: DEMO_CIRCULAR },
    { session: sessions.find((s) => s.type === "COLLEGE"), plan: COLLEGE_PLAN, title: `${DEMO_CIRCULAR} — একাদশ শ্রেণি` },
  ];
  const out = { circulars: [] as { id: number; title: string }[], applied: 0, paid: 0, rejected: 0, failed: [] as string[] };
  let serial = 0;

  for (const run of runs) {
    const seatsWanted = run.plan.map((p) => ({ p, cls: classes.find((c) => c.order === p.order) })).filter((x) => x.cls);
    if (!run.session || seatsWanted.length === 0) continue;
    const saved = await saveCircular(sdb, schoolId, null, {
      sessionId: run.session.id, title: run.title, notes: "এটি ডেমো বিজ্ঞপ্তি: আবেদনগুলো বানানো, কেউ আসল নয়।", applyFrom: from, applyTo: to, ageOn: `${year + 1}-01-01`,
      seats: seatsWanted.map(({ p, cls }) => ({ classId: cls!.id, seats: p.seats, fee: p.fee, selection: p.selection, isOpen: true, applyFrom: null, applyTo: null, minAge: p.age?.[0] ?? null, maxAge: p.age?.[1] ?? null })),
    }, actorId);
    if (!saved.ok) {
      out.failed.push(`circular: ${JSON.stringify(saved.errors ?? saved)}`);
      continue;
    }
    await setCircularPublished(sdb, schoolId, saved.id, true, actorId, new Date(now.getTime() - 7 * DAY));
    out.circulars.push({ id: saved.id, title: run.title });
    const seats = await sdb.admissionSeat.findMany({ where: { circularId: saved.id }, select: { id: true, classId: true, fee: true } });
    const offer = await electiveOffer(sdb, seats.map((s) => s.classId));

    for (const { p, cls } of seatsWanted) {
      const seat = seats.find((s) => s.classId === cls!.id)!;
      const needs = formNeeds(cls!);
      const count = Math.max(1, Math.round(p.apply * (opts.scale ?? 1)));
      for (let i = 0; i < count; i++) {
        serial++;
        const child = makeChild(r, serial, p, needs, year, cls!.order);
        // the group and, where the class and group offer them, a valid choice of subjects
        const groupId = needs.group ? (groups.length ? r.pick(groups).id : null) : null;
        const subj = needs.group || offer.electives.some((e) => e.classId === cls!.id) ? pickSubjects(r, offerFor(offer.electives, offer.rules, cls!.id, groupId)) : null;
        const extras: RawExtras = {
          groupId: groupId ? String(groupId) : "", sscRoll: "", sscRegNo: "", sscBoard: "", sscYear: "", sscGpa: "",
          electiveSubjectIds: subj?.ids.join(",") ?? "", optionalSubjectId: subj?.fourth ? String(subj.fourth) : "",
          ...(needs.ssc ? { sscRoll: String(r.int(100000, 999999)), sscRegNo: String(r.int(1000000000, 1999999999)), sscBoard: r.pick(SSC_BOARDS.slice(0, 9)), sscYear: String(year), sscGpa: (r.int(350, 500) / 100).toFixed(2) } : {}),
        };
        const f = new FormData();
        for (const [k, v] of Object.entries({ ...child.fields, seatId: String(seat.id) })) f.set(k, v);
        const parsed = parseApplicationForm(f, now);
        if (!parsed.ok) {
          out.failed.push(`${cls!.nameBn}: ${JSON.stringify(parsed.errors)}`);
          continue;
        }
        // the day it came in: somewhere in the last week (the dashboard's chart)
        const at = new Date(now.getTime() - r.int(0, 6) * DAY - r.int(0, 10) * 3600_000);
        const res = await submitApplication(sdb, schoolId, saved.id, parsed.data, extras, null, now);
        if (!res.ok) {
          out.failed.push(`${cls!.nameBn}: ${res.error} ${JSON.stringify(res.errors ?? {})}`);
          continue;
        }
        out.applied++;
        const app = await sdb.admissionApplication.findFirst({ where: { token: res.token }, select: { id: true } });
        if (!app) continue;
        await sdb.admissionApplication.updateMany({ where: { id: app.id }, data: { createdAt: at } });
        // half pay at the office, a few are rejected, the rest wait (a free class is accepted by the office later)
        const roll = r.next();
        if (Number(seat.fee) > 0 && roll < 0.5) {
          if ((await recordCash(sdb, schoolId, app.id, "ডেমো: অফিসে নগদ", actorId, now)).ok) out.paid++;
        } else if (roll < 0.6) {
          if ((await rejectApplication(sdb, schoolId, app.id, r.pick(REJECT_REASONS), actorId, now)).ok) out.rejected++;
        }
      }
    }
  }
  return { skipped: false, ...out };
}

/** A random valid choice for one class and group (none when nothing is offered). */
function pickSubjects(r: ReturnType<typeof random>, offer: { offered: OfferedElective[]; rule: { pick: number; fourthRequired: boolean } | null }) {
  if (offer.offered.length === 0) return null;
  const want = offer.rule?.pick ?? Math.min(2, offer.offered.length);
  for (let attempt = 0; attempt < 20; attempt++) {
    const ids: number[] = [];
    while (ids.length < want) {
      const open = offer.offered.filter((e) => !ids.includes(e.id) && canTick(ids, e.id, offer.offered, offer.rule));
      if (open.length === 0) break;
      ids.push(r.pick(open).id);
    }
    if (ids.length !== want) continue;
    const fourths = fourthChoices(ids, offer.offered);
    const fourth = fourths.length && (offer.rule?.fourthRequired || r.chance(0.7)) ? r.pick(fourths) : null;
    if (offer.rule?.fourthRequired && fourth === null) continue;
    return { ids, fourth };
  }
  return null;
}

/** A made-up child and family, as the form's fields. */
function makeChild(r: ReturnType<typeof random>, n: number, p: Plan, needs: FormNeeds, year: number, order: number) {
  const religion: Religion = r.chance(0.88) ? "ISLAM" : "HINDU";
  const names = religion === "ISLAM" ? MUSLIM : HINDU;
  const gender: Gender = r.chance(0.5) ? "MALE" : "FEMALE";
  const [firstBn, firstEn] = r.pick(gender === "MALE" ? names.boy : names.girl);
  const [famBn, famEn] = r.pick(gender === "MALE" ? names.family : names.girlFamily);
  const father = r.pick(names.father);
  const mother = r.pick(names.mother);
  // the age the class expects on 1 January next year (Class One 6–7, then a year more a class;
  // not born on 1 January, which would make it a year more)
  const age = p.age ? r.int(p.age[0], p.age[1]) : order + 2;
  const birthYear = year + 1 - age - 1;
  const dob = `${birthYear}-${String(r.int(2, 12)).padStart(2, "0")}-${String(r.int(1, 28)).padStart(2, "0")}`;
  const place = r.pick(PLACES);
  const prev = needs.prevSchool ? { prevSchool: r.pick(["দিগপাইত সরকারি প্রাথমিক বিদ্যালয়", "চরপাড়া উচ্চ বিদ্যালয়", "আলোকিত কিন্ডারগার্টেন", "জামালপুর জিলা স্কুল"]), prevClass: String(order - 4) } : { prevSchool: "", prevClass: "" };
  const fields: Record<string, string> = {
    photo: TEST_PHOTO,
    nameBn: `${firstBn} ${famBn}`, nameEn: `${firstEn} ${famEn}`, dateOfBirth: dob, gender, religion,
    birthRegNo: `${birthYear}${String(4750000000000 + n * 7919).padStart(13, "0").slice(-13)}`,
    ...prev,
    fatherName: father[0], fatherNameEn: father[1], fatherNid: String(1000000000 + n * 37), fatherOccupation: r.pick(["কৃষক", "ব্যবসায়ী", "চাকরিজীবী", "প্রবাসী"]),
    motherName: mother[0], motherNameEn: mother[1], motherNid: String(2000000000 + n * 41), motherOccupation: r.pick(["গৃহিণী", "শিক্ষক", "চাকরিজীবী"]),
    guardianRelation: r.chance(0.8) ? "FATHER" : "MOTHER",
    phone: `0131${String(1000000 + n).slice(-7)}`,
    "present.division": "8", "present.district": "63", "present.upazila": "475", "present.union": "4400",
    "present.village": place.village, "present.postOffice": place.office, "present.postCode": place.code,
    sameAddress: "on",
  };
  return { fields };
}
