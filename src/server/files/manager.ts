// The file manager's list (T18.3): one school's registered files (not the trash), only the kinds
// the person may see (file-access.ts), filtered by kind, used / unused and a search — the file's
// name, who uploaded it, or what it belongs to (a student's name or code, a staff member, a
// notice's title, an applicant …). Each file says where it is used, with a link to that page.
import "server-only";
import type { Prisma } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import { actorName } from "@/server/audit-log/audit-log";
import type { FileKind } from "./file-kinds";
import { BIG_BYTES, FILES_PAGE_SIZE, OLD_UNUSED_DAYS, type FileQuery } from "./file-access";
import type { TrashedFrom } from "./trash";
import { FILE_FIELDS, fileUsage, keysInUse, type Use } from "./usage";

const like = (q: string) => ({ contains: q });

/** Keys of the files whose owner matches the search (only the kinds asked for). */
async function keysByOwner(sdb: SchoolDb, q: string, kinds: ReadonlySet<FileKind>): Promise<string[]> {
  const out: string[] = [];
  const take = 500;
  const add = (rows: Record<string, unknown>[], ...fields: string[]) => {
    for (const r of rows) for (const f of fields) if (typeof r[f] === "string" && r[f]) out.push(r[f] as string);
  };
  const jobs: Promise<void>[] = [];
  if (kinds.has("studentPhoto"))
    jobs.push(sdb.student.findMany({ where: { photoUrl: { not: null }, OR: [{ nameBn: like(q) }, { nameEn: like(q) }, { studentCode: like(q) }] }, select: { photoUrl: true }, take }).then((r) => add(r, "photoUrl")));
  if (kinds.has("staffPhoto"))
    jobs.push(sdb.staff.findMany({ where: { photoUrl: { not: null }, OR: [{ nameBn: like(q) }, { nameEn: like(q) }] }, select: { photoUrl: true }, take }).then((r) => add(r, "photoUrl")));
  if (kinds.has("staffDocument"))
    jobs.push(sdb.staffDocument.findMany({ where: { OR: [{ title: like(q) }, { staff: { OR: [{ nameBn: like(q) }, { nameEn: like(q) }] } }] }, select: { fileKey: true }, take }).then((r) => add(r, "fileKey")));
  if (kinds.has("noticePdf"))
    jobs.push(sdb.notice.findMany({ where: { attachmentUrl: { not: null }, title: like(q) }, select: { attachmentUrl: true }, take }).then((r) => add(r, "attachmentUrl")));
  if (kinds.has("homeworkFile"))
    jobs.push(sdb.homework.findMany({ where: { fileKey: { not: null }, title: like(q) }, select: { fileKey: true }, take }).then((r) => add(r, "fileKey")));
  const applicant = { OR: [{ nameBn: like(q) }, { nameEn: like(q) }, { appNo: like(q) }] };
  if (kinds.has("applicantPhoto"))
    jobs.push(sdb.admissionApplication.findMany({ where: { photoKey: { not: null }, ...applicant }, select: { photoKey: true }, take }).then((r) => add(r, "photoKey")));
  if (kinds.has("admissionDocument"))
    jobs.push(sdb.admissionDocument.findMany({ where: { fileKey: { not: null }, application: applicant }, select: { fileKey: true }, take }).then((r) => add(r, "fileKey")));
  if (kinds.has("siteMember"))
    jobs.push(sdb.committeeMember.findMany({ where: { photoUrl: { not: null }, name: like(q) }, select: { photoUrl: true }, take }).then((r) => add(r, "photoUrl")));
  if (kinds.has("galleryPhoto") || kinds.has("galleryThumb"))
    jobs.push(sdb.galleryPhoto.findMany({ where: { caption: like(q) }, select: { imageUrl: true, thumbUrl: true }, take }).then((r) => add(r, ...(kinds.has("galleryPhoto") ? ["imageUrl"] : []), ...(kinds.has("galleryThumb") ? ["thumbUrl"] : []))));
  if (kinds.has("siteFacility"))
    jobs.push(sdb.facility.findMany({ where: { imageUrl: { not: null }, name: like(q) }, select: { imageUrl: true }, take }).then((r) => add(r, "imageUrl")));
  if (kinds.has("sitePopup"))
    jobs.push(sdb.sitePopup.findMany({ where: { imageUrl: { not: null }, title: like(q) }, select: { imageUrl: true }, take }).then((r) => add(r, "imageUrl")));
  if (kinds.has("siteVideo"))
    jobs.push(sdb.galleryVideo.findMany({ where: { coverUrl: { not: null }, title: like(q) }, select: { coverUrl: true }, take }).then((r) => add(r, "coverUrl")));
  if (kinds.has("siteSlide"))
    jobs.push(sdb.siteSlide.findMany({ where: { caption: like(q) }, select: { imageUrl: true }, take }).then((r) => add(r, "imageUrl")));
  await Promise.all(jobs);
  return [...new Set(out)];
}

const uploaderSelect = {
  id: true, schoolId: true, email: true, phone: true, username: true,
  staff: { select: { nameBn: true, nameEn: true } },
  guardian: { select: { name: true } },
  student: { select: { nameBn: true, nameEn: true } },
} as const;

export type FileUse = { place: Use["place"]; label: string; href: string | null };

/** What each use is called and where it opens (names read through `sdb`). */
export async function describe(sdb: SchoolDb, uses: Use[], bn: boolean): Promise<Map<Use, FileUse>> {
  const ids = (model: Use["model"]) => [...new Set(uses.filter((u) => u.model === model).map((u) => u.id))];
  const none = Promise.resolve([] as never[]);
  const [students, staff, docs, notices, homework, apps, appDocs, members, facilities, gallery, slides, popups, expenses, videos, entries] = await Promise.all([
    ids("student").length ? sdb.student.findMany({ where: { id: { in: ids("student") } }, select: { id: true, nameBn: true, nameEn: true, studentCode: true } }) : none,
    ids("staff").length ? sdb.staff.findMany({ where: { id: { in: ids("staff") } }, select: { id: true, nameBn: true, nameEn: true } }) : none,
    ids("staffDocument").length ? sdb.staffDocument.findMany({ where: { id: { in: ids("staffDocument") } }, select: { id: true, title: true, staffId: true, staff: { select: { nameBn: true, nameEn: true } } } }) : none,
    ids("notice").length ? sdb.notice.findMany({ where: { id: { in: ids("notice") } }, select: { id: true, title: true } }) : none,
    ids("homework").length ? sdb.homework.findMany({ where: { id: { in: ids("homework") } }, select: { id: true, title: true } }) : none,
    ids("admissionApplication").length ? sdb.admissionApplication.findMany({ where: { id: { in: ids("admissionApplication") } }, select: { id: true, circularId: true, appNo: true, nameBn: true, nameEn: true } }) : none,
    ids("admissionDocument").length ? sdb.admissionDocument.findMany({ where: { id: { in: ids("admissionDocument") } }, select: { id: true, application: { select: { id: true, circularId: true, appNo: true, nameBn: true, nameEn: true } } } }) : none,
    ids("committeeMember").length ? sdb.committeeMember.findMany({ where: { id: { in: ids("committeeMember") } }, select: { id: true, name: true } }) : none,
    ids("facility").length ? sdb.facility.findMany({ where: { id: { in: ids("facility") } }, select: { id: true, name: true } }) : none,
    ids("galleryPhoto").length ? sdb.galleryPhoto.findMany({ where: { id: { in: ids("galleryPhoto") } }, select: { id: true, caption: true } }) : none,
    ids("siteSlide").length ? sdb.siteSlide.findMany({ where: { id: { in: ids("siteSlide") } }, select: { id: true, caption: true } }) : none,
    ids("sitePopup").length ? sdb.sitePopup.findMany({ where: { id: { in: ids("sitePopup") } }, select: { id: true, title: true } }) : none,
    ids("expense").length ? sdb.expense.findMany({ where: { id: { in: ids("expense") } }, select: { id: true, category: true, amount: true, date: true } }) : none,
    ids("galleryVideo").length ? sdb.galleryVideo.findMany({ where: { id: { in: ids("galleryVideo") } }, select: { id: true, title: true } }) : none,
    ids("studentEntry").length ? sdb.studentEntry.findMany({ where: { id: { in: ids("studentEntry") } }, select: { id: true, formId: true, entryNo: true, nameBn: true, nameEn: true } }) : none,
  ]);
  const by = <T extends { id: number }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));
  const m = { students: by(students), staff: by(staff), docs: by(docs), notices: by(notices), homework: by(homework), apps: by(apps), appDocs: by(appDocs), members: by(members), facilities: by(facilities), gallery: by(gallery), slides: by(slides), popups: by(popups), expenses: by(expenses), videos: by(videos), entries: by(entries) };
  const name = (p: { nameBn: string | null; nameEn: string }) => (bn && p.nameBn) || p.nameEn;
  const out = new Map<Use, FileUse>();
  for (const u of uses) {
    let label = "";
    let href: string | null = null;
    switch (u.model) {
      case "school": href = "/admin/settings/school"; break;
      case "schoolWebsite": href = "/admin/settings/website"; break;
      case "student": { const s = m.students.get(u.id); label = s ? `${name(s)} (${s.studentCode})` : ""; href = `/admin/students/${u.id}`; break; }
      case "staff": { const s = m.staff.get(u.id); label = s ? name(s) : ""; href = `/admin/staff/${u.id}`; break; }
      case "staffDocument": { const d = m.docs.get(u.id); label = d ? `${name(d.staff)} · ${d.title}` : ""; href = d ? `/admin/staff/${d.staffId}/documents` : null; break; }
      case "notice": label = m.notices.get(u.id)?.title ?? ""; href = `/admin/notices/${u.id}`; break;
      case "homework": label = m.homework.get(u.id)?.title ?? ""; href = `/admin/homework/${u.id}`; break;
      case "admissionApplication": { const a = m.apps.get(u.id); label = a ? `${name(a)} (${a.appNo})` : ""; href = a ? `/admin/admission/${a.circularId}/applications/${a.id}` : null; break; }
      case "admissionDocument": { const a = m.appDocs.get(u.id)?.application; label = a ? `${name(a)} (${a.appNo})` : ""; href = a ? `/admin/admission/${a.circularId}/applications/${a.id}` : null; break; }
      case "studentEntry": { const e = m.entries.get(u.id); label = e ? `${name(e)} (${e.entryNo})` : ""; href = e ? `/admin/students/collect/${e.formId}/${e.id}` : null; break; }
      case "committeeMember": label = m.members.get(u.id)?.name ?? ""; href = "/admin/settings/website/committee"; break;
      case "facility": label = m.facilities.get(u.id)?.name ?? ""; href = "/admin/settings/website/facilities"; break;
      case "galleryPhoto": label = m.gallery.get(u.id)?.caption ?? ""; href = "/admin/settings/website/gallery"; break;
      case "siteSlide": label = m.slides.get(u.id)?.caption ?? ""; href = "/admin/settings/website"; break;
      case "sitePopup": label = m.popups.get(u.id)?.title ?? ""; href = "/admin/settings/website/popups"; break;
      case "galleryVideo": label = m.videos.get(u.id)?.title ?? ""; href = "/admin/settings/website/gallery#videos"; break;
      case "expense": { const e = m.expenses.get(u.id); label = e ? `${e.category} · ৳${e.amount.toFixed(2)}` : ""; href = e ? `/admin/expenses?month=${e.date.toISOString().slice(0, 7)}` : "/admin/expenses"; break; }
    }
    out.set(u, { place: u.place, label, href });
  }
  return out;
}

/** One page of the list for these visible kinds. */
export async function listFiles(sdb: SchoolDb, schoolId: number, visible: readonly FileKind[], q: FileQuery, bn: boolean, now = new Date()) {
  const kinds = q.kind && visible.includes(q.kind) ? [q.kind] : [...visible];
  const and: Prisma.StoredFileWhereInput[] = [{ deletedAt: null }, { kind: { in: kinds } }];
  if (q.status !== "all") {
    const used = [...(await keysInUse(sdb))];
    and.push(q.status === "used" ? { key: { in: used } } : { key: { notIn: used } });
    if (q.status === "oldUnused") and.push({ createdAt: { lt: new Date(now.getTime() - OLD_UNUSED_DAYS * 86_400_000) } });
  }
  if (q.size === "big") and.push({ bytes: { gt: BIG_BYTES }, contentType: { startsWith: "image/" } });
  if (q.q) {
    const [owned, uploaders] = await Promise.all([
      keysByOwner(sdb, q.q, new Set(kinds)),
      sdb.user.findMany({ where: { OR: [{ staff: { OR: [{ nameBn: like(q.q) }, { nameEn: like(q.q) }] } }, { email: like(q.q) }, { phone: like(q.q) }] }, select: { id: true }, take: 200 }),
    ]);
    and.push({ OR: [{ key: like(q.q) }, ...(owned.length ? [{ key: { in: owned } }] : []), ...(uploaders.length ? [{ uploadedById: { in: uploaders.map((u) => u.id) } }] : [])] });
  }
  const where: Prisma.StoredFileWhereInput = { AND: and };
  const total = kinds.length ? await sdb.storedFile.count({ where }) : 0;
  const pages = Math.max(1, Math.ceil(total / FILES_PAGE_SIZE));
  const page = Math.min(q.page, pages);
  const orderBy: Prisma.StoredFileOrderByWithRelationInput[] = q.sort === "big" ? [{ bytes: "desc" }, { id: "desc" }] : q.sort === "old" ? [{ createdAt: "asc" }, { id: "asc" }] : [{ createdAt: "desc" }, { id: "desc" }];
  const rows = total ? await sdb.storedFile.findMany({ where, orderBy, skip: (page - 1) * FILES_PAGE_SIZE, take: FILES_PAGE_SIZE, select: { id: true, key: true, kind: true, bytes: true, contentType: true, uploadedById: true, createdAt: true } }) : [];

  const [usage, uploaders] = await Promise.all([
    fileUsage(sdb, rows.map((r) => r.key)),
    sdb.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => (r.uploadedById ? [r.uploadedById] : [])))] } }, select: uploaderSelect }),
  ]);
  const names = await describe(sdb, [...usage.values()].flat(), bn);
  const who = new Map(uploaders.map((u) => [u.id, actorName(u, schoolId)]));
  const files = rows.map((r) => {
    const by = r.uploadedById ? who.get(r.uploadedById) ?? null : null;
    return {
      ...r,
      kind: r.kind as FileKind,
      name: r.key.split("/").pop() ?? r.key,
      uploader: by ? (by.platform ? null : (bn ? by.nameBn : by.nameEn) || null) : null,
      uses: (usage.get(r.key) ?? []).map((u) => names.get(u)!),
    };
  });
  return { files, total, page, pages };
}

/** The visible kinds at a glance (how many files, how big) — the filter's numbers. */
export async function kindCounts(sdb: SchoolDb, visible: readonly FileKind[]) {
  const rows = await sdb.storedFile.groupBy({ by: ["kind"], where: { deletedAt: null, kind: { in: [...visible] } }, _count: { _all: true }, _sum: { bytes: true } });
  return new Map(rows.map((r) => [r.kind as FileKind, { count: r._count._all, bytes: r._sum.bytes ?? 0 }]));
}

/** The trash (T18.4): what was deleted, where it was used, who deleted it, when it goes for good. */
export async function listTrash(sdb: SchoolDb, schoolId: number, visible: readonly FileKind[], pageAsked: number, bn: boolean) {
  const where: Prisma.StoredFileWhereInput = { deletedAt: { not: null }, kind: { in: [...visible] } };
  const sum = visible.length ? await sdb.storedFile.aggregate({ where, _count: { _all: true }, _sum: { bytes: true } }) : null;
  const total = sum?._count._all ?? 0;
  const bytes = sum?._sum.bytes ?? 0;
  const pages = Math.max(1, Math.ceil(total / FILES_PAGE_SIZE));
  const page = Math.min(pageAsked, pages);
  const rows = total ? await sdb.storedFile.findMany({ where, orderBy: [{ deletedAt: "desc" }, { id: "desc" }], skip: (page - 1) * FILES_PAGE_SIZE, take: FILES_PAGE_SIZE, select: { id: true, key: true, kind: true, bytes: true, contentType: true, deletedAt: true, deletedById: true, trashedFrom: true } }) : [];
  const from = rows.map((r) => asTrashedFrom(r.trashedFrom));
  const spotUses: Use[] = from.flatMap((f) => f.spots.map((s) => ({ model: s.model, field: s.field, id: s.id, place: placeOf(s.model, s.field) })));
  const [names, deleters] = await Promise.all([
    describe(sdb, spotUses, bn),
    sdb.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => (r.deletedById ? [r.deletedById] : [])))] } }, select: uploaderSelect }),
  ]);
  const who = new Map(deleters.map((u) => [u.id, actorName(u, schoolId)]));
  let i = 0;
  const files = rows.map((r, n) => {
    const f = from[n];
    const was: { place: Use["place"]; label: string }[] = [
      ...f.spots.map(() => names.get(spotUses[i++])!).map((u) => ({ place: u.place, label: u.label })),
      ...f.rows.map((row) => ({ place: ROW_PLACE[row.model], label: String(row.data.caption ?? row.data.title ?? "") })),
    ];
    const by = r.deletedById ? who.get(r.deletedById) ?? null : null;
    return {
      id: r.id, key: r.key, kind: r.kind as FileKind, bytes: r.bytes, contentType: r.contentType, deletedAt: r.deletedAt!,
      name: r.key.split("/").pop() ?? r.key,
      was, pair: f.pair,
      deletedBy: by && !by.platform ? (bn ? by.nameBn : by.nameEn) || null : null,
    };
  });
  return { files, total, bytes, page, pages };
}

const ROW_PLACE: Record<TrashedFrom["rows"][number]["model"], Use["place"]> = { siteSlide: "siteSlide", galleryPhoto: "galleryPhoto", staffDocument: "staffDocument" };
const placeOf = (model: string, field: string): Use["place"] => FILE_FIELDS.find((f) => f.model === model && f.field === field)?.place ?? "logo";
const asTrashedFrom = (v: Prisma.JsonValue | null): TrashedFrom => {
  const o = (v ?? {}) as Partial<TrashedFrom>;
  return { spots: o.spots ?? [], rows: o.rows ?? [], pair: o.pair ?? null };
};
