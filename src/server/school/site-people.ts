// Teachers and staff on the school's website (T6.8): who is shown (active, "on the website"), as a
// teacher or other staff, in the school's order. A photo and a phone number are personal: shown
// only when the school ticked them for that person. The ticked photo is then public at its own
// address (the files route asks isPublicStaffPhoto), and stops being public when unticked.
import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";

const order = [{ joiningDate: "asc" as const }, { id: "asc" as const }];
/** The school's numbers first (1, 2, 3 …); no number (0) after them; then by joining date (the query's order). */
const byNumber = <T extends { siteOrder: number }>(rows: T[]) =>
  rows.map((r, i) => ({ r, i })).sort((a, b) => (a.r.siteOrder || Infinity) - (b.r.siteOrder || Infinity) || a.i - b.i).map((x) => x.r);
const shown = { isActive: true, onWebsite: true } as const;

/**
 * `subject`: a teacher's main subject; `degree`: what the school wrote as the qualification, else
 * the latest exam passed with its subject ("স্নাতক (সম্মান), গণিত") — no result (T11.6).
 */
export type SitePerson = {
  id: number; nameBn: string | null; nameEn: string; designation: string; photo: string | null; phone: string | null;
  subject: { nameBn: string; nameEn: string } | null; degree: string | null;
};

/** The people on the website, teachers and other staff apart; `limit` per group (the home page). */
export async function sitePeople(sdb: SchoolDb, limit?: number) {
  const rows = await sdb.staff.findMany({
    where: shown,
    orderBy: order,
    select: {
      id: true, nameBn: true, nameEn: true, designation: true, category: true, photoUrl: true, sitePhoto: true, phone: true, sitePhone: true, siteOrder: true,
      qualification: true, mainSubject: { select: { nameBn: true, nameEn: true } },
      educations: { orderBy: [{ year: "desc" }, { id: "desc" }], take: 1, select: { exam: true, subject: true } },
    },
  }).then(byNumber);
  const person = (r: (typeof rows)[number]): SitePerson => ({
    id: r.id, nameBn: r.nameBn, nameEn: r.nameEn, designation: r.designation,
    photo: r.sitePhoto ? r.photoUrl : null, phone: r.sitePhone ? r.phone : null,
    subject: r.category === "TEACHER" ? r.mainSubject : null,
    degree: r.qualification || (r.educations[0] ? [r.educations[0].exam, r.educations[0].subject].filter(Boolean).join(", ") : null),
  });
  const teachers = rows.filter((r) => r.category === "TEACHER");
  const staff = rows.filter((r) => r.category === "STAFF");
  return {
    teachers: teachers.slice(0, limit).map(person),
    staff: staff.slice(0, limit).map(person),
    counts: { teachers: teachers.length, staff: staff.length },
  };
}
export type SitePeople = Awaited<ReturnType<typeof sitePeople>>;

/**
 * One person's page on the website (T11.6): only someone the school shows there (active, "on the
 * website"). What they do here — no personal details (parents, birth date, NID, addresses, bank):
 * the designation, since when here, a teacher's main subject and this session's classes, exams
 * passed (without the result), trainings, earlier jobs. Photo and phone as ticked.
 */
export async function siteProfile(sdb: SchoolDb, staffId: number) {
  const s = await sdb.staff.findFirst({
    where: { id: staffId, ...shown },
    select: {
      id: true, nameBn: true, nameEn: true, designation: true, category: true, photoUrl: true, sitePhoto: true, phone: true, sitePhone: true, joiningDate: true,
      mainSubject: { select: { nameBn: true, nameEn: true } },
      educations: { orderBy: [{ year: "desc" }, { id: "desc" }], select: { id: true, exam: true, subject: true, institution: true, year: true } },
      trainings: { orderBy: [{ fromDate: "desc" }, { id: "desc" }], select: { id: true, title: true, organizer: true, fromDate: true, days: true } },
      experiences: { orderBy: [{ fromDate: "desc" }, { id: "desc" }], select: { id: true, designation: true, institution: true, fromDate: true, toDate: true } },
    },
  });
  if (!s) return null;
  const teacher = s.category === "TEACHER";
  const taught = teacher
    ? await sdb.teacherSubjectAssignment.findMany({
        where: { staffId, session: { isCurrent: true } },
        select: { subject: { select: { id: true, nameBn: true, nameEn: true, paperOf: { select: { id: true, nameBn: true, nameEn: true } } } }, section: { select: { class: { select: { id: true, order: true, nameBn: true, nameEn: true } } } } },
      })
    : [];
  // "Mathematics: Class 6, 7" — a subject's two papers count once, classes in their order
  const subjects = new Map<number, { nameBn: string; nameEn: string; classes: Map<number, { order: number; nameBn: string; nameEn: string }> }>();
  for (const t of taught) {
    const sub = t.subject.paperOf ?? t.subject;
    const row = subjects.get(sub.id) ?? { nameBn: sub.nameBn, nameEn: sub.nameEn, classes: new Map() };
    row.classes.set(t.section.class.id, t.section.class);
    subjects.set(sub.id, row);
  }
  const year = (d: Date | null) => (d ? d.getUTCFullYear() : null);
  return {
    id: s.id, nameBn: s.nameBn, nameEn: s.nameEn, designation: s.designation, teacher,
    photo: s.sitePhoto ? s.photoUrl : null, phone: s.sitePhone ? s.phone : null,
    since: year(s.joiningDate),
    mainSubject: teacher ? s.mainSubject : null,
    teaching: [...subjects.values()].map((x) => ({ nameBn: x.nameBn, nameEn: x.nameEn, classes: [...x.classes.values()].sort((a, b) => a.order - b.order) })),
    educations: s.educations,
    trainings: s.trainings.map((t) => ({ id: t.id, title: t.title, organizer: t.organizer, year: year(t.fromDate), days: t.days })),
    experiences: s.experiences.map((x) => ({ id: x.id, designation: x.designation, institution: x.institution, from: year(x.fromDate), to: year(x.toDate) })),
  };
}
export type SiteProfile = NonNullable<Awaited<ReturnType<typeof siteProfile>>>;

/** Is this file the photo of someone shown on the website with the photo ticked? */
export async function isPublicStaffPhoto(schoolId: number, key: string) {
  return (await db.staff.count({ where: { schoolId, photoUrl: key, sitePhoto: true, ...shown } })) > 0;
}

// ── The settings page ─────────────────────────────────────────────────

export async function peopleSettings(sdb: SchoolDb) {
  const rows = await sdb.staff.findMany({
    where: { isActive: true },
    orderBy: order,
    select: { id: true, nameBn: true, nameEn: true, designation: true, photoUrl: true, category: true, onWebsite: true, sitePhoto: true, sitePhone: true, siteOrder: true },
  });
  return byNumber(rows).sort((a, b) => (a.category === b.category ? 0 : a.category === "TEACHER" ? -1 : 1));
}

export type PeopleRow = { id: number; category: "TEACHER" | "STAFF"; onWebsite: boolean; sitePhoto: boolean; sitePhone: boolean; siteOrder: number };

/** The whole list at once (one form); only the rows that changed are written and audited. */
export async function savePeopleSettings(sdb: SchoolDb, schoolId: number, rows: PeopleRow[], actorId: number) {
  const ids = rows.map((r) => r.id);
  const before = await sdb.staff.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true, nameEn: true, category: true, onWebsite: true, sitePhoto: true, sitePhone: true, siteOrder: true } });
  const was = new Map(before.map((b) => [b.id, b]));
  let changed = 0;
  await sdb.$transaction(async (tx) => {
    for (const r of rows) {
      const b = was.get(r.id);
      if (!b) continue; // not this school's, or left
      const after = { category: r.category, onWebsite: r.onWebsite, sitePhoto: r.sitePhoto, sitePhone: r.sitePhone, siteOrder: r.siteOrder };
      const old = { category: b.category, onWebsite: b.onWebsite, sitePhoto: b.sitePhoto, sitePhone: b.sitePhone, siteOrder: b.siteOrder };
      if (JSON.stringify(after) === JSON.stringify(old)) continue;
      await tx.staff.updateMany({ where: { id: r.id }, data: after });
      await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Staff", entityId: r.id, before: { name: b.nameEn, ...old }, after: { name: b.nameEn, ...after } });
      changed++;
    }
  });
  return { changed };
}

/** Reads the settings form: per person `cat:<id>`, `web:<id>`, `photo:<id>`, `phone:<id>`, `order:<id>`. */
export function parsePeopleForm(formData: FormData): PeopleRow[] {
  const ids = formData.getAll("id").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  return ids.map((id) => {
    const n = Number(String(formData.get(`order:${id}`) ?? "").replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))));
    return {
      id,
      category: formData.get(`cat:${id}`) === "STAFF" ? "STAFF" : "TEACHER",
      onWebsite: formData.get(`web:${id}`) === "on",
      sitePhoto: formData.get(`photo:${id}`) === "on",
      sitePhone: formData.get(`phone:${id}`) === "on",
      siteOrder: Number.isInteger(n) && n >= 0 && n <= 9999 ? n : 0,
    };
  });
}
