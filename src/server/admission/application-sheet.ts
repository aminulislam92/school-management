// One online application as a printed A4 form (ভর্তি আবেদন ফরম): what the parent sent, the
// application number, the class, the fee and how it stands. The parent downloads it from their
// copy (/admission/a/<token>/form), the office from the application's page.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";
import { fileDataUri } from "@/server/storage/data-uri";
import { readSubjectIds, subjectLines, subjectNames } from "./application-subjects";
import { feeState } from "./payments";

export async function applicationSheetData(sdb: SchoolDb, where: { id: number } | { token: string }) {
  const a = await sdb.admissionApplication.findFirst({
    where,
    select: {
      id: true, appNo: true, token: true, status: true, createdAt: true, nameBn: true, nameEn: true, dateOfBirth: true, gender: true, religion: true, birthRegNo: true,
      prevSchool: true, prevClass: true, photoKey: true, examRoll: true,
      fatherName: true, fatherNameEn: true, fatherPhone: true, fatherNid: true, fatherOccupation: true, fatherDead: true,
      motherName: true, motherNameEn: true, motherPhone: true, motherNid: true, motherOccupation: true, motherDead: true,
      guardianRelation: true, guardianName: true, guardianLabel: true, guardianNid: true, guardianOccupation: true, phone: true,
      address: true, permanentAddress: true,
      sscRoll: true, sscRegNo: true, sscBoard: true, sscYear: true, sscGpa: true, electiveSubjectIds: true, optionalSubjectId: true,
      group: { select: { nameBn: true, nameEn: true } },
      seat: { select: { fee: true, selection: true, class: { select: { nameBn: true, nameEn: true } } } },
      circular: { select: { title: true, session: { select: { name: true } } } },
      payments: { where: { purpose: "APPLICATION" }, orderBy: { id: "desc" }, select: { method: true, status: true, amount: true, trxId: true, createdAt: true, verifiedAt: true } },
    },
  });
  if (!a) return null;
  const school = await sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, eiin: true, phone: true, addressLine: true, upazila: true, district: true, logoUrl: true } });
  const [logo, photo, names] = await Promise.all([
    fileDataUri(school.logoUrl), fileDataUri(a.photoKey),
    subjectNames(sdb, [...readSubjectIds(a.electiveSubjectIds), ...(a.optionalSubjectId ? [a.optionalSubjectId] : [])]), // T10.10
  ]);
  const st = feeState(a);
  return {
    school: { nameBn: school.nameBn, nameEn: school.nameEn, eiin: school.eiin, phone: school.phone, address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", "), logo },
    a: { ...a, sscGpa: a.sscGpa?.toFixed(2) ?? null, dateOfBirth: a.dateOfBirth.toISOString().slice(0, 10) },
    photo,
    subjects: { bn: subjectLines(a, names, true), en: subjectLines(a, names, false) },
    fee: { amount: st.fee, free: st.free, paid: st.verified ? { method: st.verified.method, at: st.verified.verifiedAt ?? st.verified.createdAt } : null, waiting: st.pending ? { method: st.pending.method, trxId: st.pending.trxId } : null },
  };
}

export type ApplicationSheetData = NonNullable<Awaited<ReturnType<typeof applicationSheetData>>>;
