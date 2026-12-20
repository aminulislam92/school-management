// Online applications (T6.9). A parent applies from the school's website without logging in:
// the row gets an application number ("2027-0012", what they quote at the office) and a
// secret token (the link to their own printable copy). One application per child (birth
// registration number) per circular. Bots are kept out by a hidden field and two limits:
// per internet address per hour, and per phone number per circular.
// The school's side lists them (ADMIN / OFFICE_STAFF); paying and approving is T6.10,
// choosing (lottery / exam marks) T6.11.
import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma, type ApplicationStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { toEnglishDigits } from "@/lib/bangla";
import { dateOnly, ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import { schoolSubscriptionAt } from "@/server/school/subscription-access";
import { toDhakaYmd } from "@/lib/dates";
import { placeLine, placeOk } from "@/server/geo/local";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";
import { electiveOffer } from "@/server/academic/elective-offer";
import { offerFor } from "@/server/services/electives";
import { APPLY_PER_IP_HOUR, APPLY_PER_PHONE, appNo, classRules, formNeeds, normalizeAppNo, PHOTO_PREFIX, seatPhase, type ApplicationInput, type RawExtras } from "./admission-schema";
import { notify } from "@/server/notifications/notify";

export const STATUSES = ["SUBMITTED", "PAID", "REJECTED", "SELECTED", "WAITING", "NOT_SELECTED", "ADMITTED"] as const satisfies readonly ApplicationStatus[];
export const APPLICATION_PAGE_SIZE = 50;

/**
 * May this school take applications on its website now? It must be open (not suspended by
 * the super admin), have the admission module in its plan, and not be view-only.
 */
export async function admissionOnline(schoolId: number, now: Date): Promise<boolean> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { status: true } });
  if (school?.status !== "ACTIVE") return false;
  const [features, sub] = await Promise.all([schoolFeaturesAt(schoolId, now), schoolSubscriptionAt(schoolId, now)]);
  return features.has("admission") && !sub.readOnly;
}

export type ApplyResult = { ok: true; token: string; appNo: string } | { ok: false; error: "closed" | "seatId" | "fields" | "duplicate" | "tooMany" | "busy"; errors?: Record<string, string> };

/** `extras` are the class-dependent fields as typed (group, SSC result); the class decides which count. */
export async function submitApplication(sdb: SchoolDb, schoolId: number, circularId: number, input: ApplicationInput, extras: RawExtras, ip: string | null, now: Date): Promise<ApplyResult> {
  if (!(await admissionOnline(schoolId, now))) return { ok: false, error: "closed" };
  const seat = await sdb.admissionSeat.findFirst({
    where: { id: input.seatId, circularId },
    select: { id: true, isOpen: true, applyFrom: true, applyTo: true, minAge: true, maxAge: true, classId: true, class: { select: { level: true, order: true, hasGroups: true } }, circular: { select: { id: true, publishedAt: true, applyFrom: true, applyTo: true, ageOn: true, session: { select: { name: true } } } } },
  });
  if (!seat) return { ok: false, error: "seatId", errors: { seatId: "seatId" } };
  if (seatPhase(seat.circular, seat, now) !== "open") return { ok: false, error: "closed" }; // the class's own dates and switch

  // the class's own rules: age limits, previous school, group, SSC result
  const needs = formNeeds(seat.class);
  const [groups, offer] = await Promise.all([
    needs.group ? sdb.group.findMany({ where: { isActive: true }, select: { id: true } }) : [],
    electiveOffer(sdb, [seat.classId]), // T10.9: the subjects to choose from (by group)
  ]);
  const rules = classRules(extras, input, {
    needs, minAge: seat.minAge, maxAge: seat.maxAge, groupIds: groups.map((g) => g.id), thisYear: Number(toDhakaYmd(now).slice(0, 4)),
    subjectsFor: (groupId) => offerFor(offer.electives, offer.rules, seat.classId, groupId),
    day: seat.circular.ageOn ? seat.circular.ageOn.toISOString().slice(0, 10) : toDhakaYmd(seat.applyTo ?? seat.circular.applyTo),
  });
  if (!rules.ok) return { ok: false, error: "fields", errors: rules.errors };

  const hourAgo = new Date(now.getTime() - 3600_000);
  const [byIp, byPhone, same] = await Promise.all([
    ip ? sdb.admissionApplication.count({ where: { ip, createdAt: { gte: hourAgo } } }) : 0,
    sdb.admissionApplication.count({ where: { circularId, phone: input.phone } }),
    sdb.admissionApplication.findFirst({ where: { circularId, birthRegNo: input.birthRegNo }, select: { id: true } }),
  ]);
  if (same) return { ok: false, error: "duplicate", errors: { birthRegNo: "duplicate" } };
  if (byIp >= APPLY_PER_IP_HOUR || byPhone >= APPLY_PER_PHONE) return { ok: false, error: "tooMany" };

  // the union must be one of the upazila's (the browser only knew the upazila)
  const placeErrors: Record<string, string> = {};
  if (!placeOk(input.present)) placeErrors["present.union"] = "union";
  if (input.permanent && !placeOk(input.permanent)) placeErrors["permanent.union"] = "union";
  if (Object.keys(placeErrors).length) return { ok: false, error: "fields", errors: placeErrors };

  // the photo, cleaned like every other (real JPEG/PNG, 3:4, no hidden data), under the school's folder
  const cleaned = await cleanImage(Buffer.from(input.photo.slice(PHOTO_PREFIX.length), "base64"), "photo");
  if (!cleaned.ok) return { ok: false, error: "fields", errors: { photo: "photo" } };
  const store = getFileStore();
  const photoKey = `schools/${schoolId}/applications/${randomBytes(9).toString("hex")}.${cleaned.ext}`;
  await store.put(photoKey, cleaned.data);

  const prefix = appNo(seat.circular.session.name, 0).slice(0, 5); // "2027-"
  const { seatId, dateOfBirth, present, permanent, photo, ...rest } = input;
  void photo; // stored above as a file, not in the row
  const places = {
    address: placeLine(present), presentPlace: present,
    permanentAddress: permanent ? placeLine(permanent) : null, permanentPlace: permanent ?? Prisma.DbNull,
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await sdb.$transaction(async (tx) => {
        // applications are never deleted, so the count is the last number
        const taken = await tx.admissionApplication.count({ where: { appNo: { startsWith: prefix } } });
        const no = appNo(seat.circular.session.name, taken + 1 + attempt);
        const token = randomBytes(18).toString("base64url");
        const { electiveSubjectIds, ...extras } = rules.extras;
        const made = await tx.admissionApplication.create({
          data: { schoolId, circularId, seatId, appNo: no, token, ...rest, ...places, photoKey, ...extras, electiveSubjectIds: electiveSubjectIds ?? Prisma.DbNull, dateOfBirth: dateOnly(dateOfBirth), ip },
          select: { id: true },
        });
        // T14.3: the admission office
        await notify(tx, { schoolId, to: { permission: "admission.manage" }, kind: "admission.applied", params: { name: input.nameBn, appNo: no }, link: `/admin/admission/${circularId}/applications/${made.id}`, refKey: `app:${made.id}` });
        return { ok: true as const, token, appNo: no };
      });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) {
        await store.delete(photoKey).catch(() => {});
        throw e;
      }
      const target = String((e.meta as { target?: unknown } | undefined)?.target ?? "");
      if (target.includes("birthRegNo")) {
        await store.delete(photoKey).catch(() => {});
        return { ok: false, error: "duplicate", errors: { birthRegNo: "duplicate" } };
      }
      // two parents got the same number at the same moment: take the next one
    }
  }
  await store.delete(photoKey).catch(() => {});
  return { ok: false, error: "busy" };
}

const fullSelect = {
  id: true, appNo: true, token: true, status: true, nameBn: true, nameEn: true, dateOfBirth: true, gender: true, religion: true, birthRegNo: true,
  prevSchool: true, prevClass: true, fatherName: true, motherName: true, guardianRelation: true, phone: true, address: true, createdAt: true,
  fatherNameEn: true, fatherPhone: true, fatherNid: true, fatherOccupation: true, fatherDead: true,
  motherNameEn: true, motherPhone: true, motherNid: true, motherOccupation: true, motherDead: true,
  guardianName: true, guardianLabel: true, guardianNid: true, guardianOccupation: true, permanentAddress: true, photoKey: true,
  groupId: true, sscRoll: true, sscRegNo: true, sscBoard: true, sscYear: true, sscGpa: true, group: { select: { nameBn: true, nameEn: true } }, decisionNote: true,
  electiveSubjectIds: true, optionalSubjectId: true, // T10.9
  seat: { select: { id: true, classId: true, fee: true, selection: true, selectedAt: true, resultAt: true, resultNote: true, examAt: true, examPlace: true, examRooms: true, class: { select: { nameBn: true, nameEn: true } } } },
  circular: { select: { id: true, title: true, notes: true, applyTo: true, quotas: true, session: { select: { name: true } } } },
  meritPos: true, examRoll: true, admitBy: true, quota: true, quotaRefused: true, twinAppNo: true, selectedVia: true,
} as const;

/**
 * The parent's own copy, by the secret in their link. Until the class's result is published
 * (T6.11) a chosen / waiting / not chosen child still shows "accepted": the office may run the
 * choice again. A waiting child sees their place among those still waiting.
 */
export async function applicationByToken(sdb: SchoolDb, token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  const a = await sdb.admissionApplication.findUnique({ where: { token }, select: fullSelect });
  if (!a) return null;
  const { meritPos, ...rest } = a;
  const hidden = !a.seat.resultAt && (a.status === "SELECTED" || a.status === "WAITING" || a.status === "NOT_SELECTED");
  const waitingPlace =
    a.status === "WAITING" && a.seat.resultAt && meritPos !== null
      ? await sdb.admissionApplication.count({ where: { seatId: a.seat.id, status: "WAITING", meritPos: { lte: meritPos } } })
      : null;
  return {
    ...rest,
    status: hidden ? ("PAID" as const) : a.status,
    // a decision note on a child taken off the list after the result is the reason (shown)
    decisionNote: hidden ? null : a.decisionNote,
    waitingPlace,
    sscGpa: a.sscGpa?.toFixed(2) ?? null,
    // T10.2: a chosen child's last day to get admitted
    admitBy: !hidden && a.status === "SELECTED" && a.admitBy ? ymdOf(a.admitBy) : null,
    seat: { ...a.seat, fee: a.seat.fee.toString(), resultNote: a.seat.resultAt ? a.seat.resultNote : null },
  };
}
export type ApplicationCopy = NonNullable<Awaited<ReturnType<typeof applicationByToken>>>;

/**
 * "Find my application": the application number — or, when the parent lost it, the child's
 * 17-digit birth registration number — and the mobile given in it; both must match (the newest
 * application of that child with that mobile). Returns the token.
 */
export async function findApplication(sdb: SchoolDb, no: string, phone: string): Promise<string | null> {
  const digits = toEnglishDigits(no).replace(/[\s-]/g, "");
  if (/^\d{17}$/.test(digits)) {
    const a = await sdb.admissionApplication.findFirst({ where: { birthRegNo: digits, phone }, orderBy: { id: "desc" }, select: { token: true } });
    return a?.token ?? null;
  }
  const n = normalizeAppNo(no);
  if (!n) return null;
  const a = await sdb.admissionApplication.findFirst({ where: { appNo: n, phone }, select: { token: true } });
  return a?.token ?? null;
}

// ── The school's side ──────────────────────────────────────────────────

export type ApplicationFilter = { seatId: number | null; status: ApplicationStatus | null; waiting: boolean; q: string; page: number };

export function parseApplicationParams(p: Record<string, string | string[] | undefined>): ApplicationFilter {
  const one = (k: string) => {
    const v = p[k];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  };
  const seat = Number(one("class"));
  const status = one("status") as ApplicationStatus;
  const page = Number(one("page"));
  return {
    seatId: Number.isInteger(seat) && seat > 0 ? seat : null,
    status: (STATUSES as readonly string[]).includes(status) ? status : null,
    waiting: one("fee") === "waiting", // a TrxID waiting for the office (T6.10)
    q: one("q").trim().slice(0, 60),
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

function where(circularId: number, f: ApplicationFilter): Prisma.AdmissionApplicationWhereInput {
  const q = f.q.replace(/\s+/g, " ");
  const digits = q.replace(/[^0-9০-৯-]/g, "");
  // the printed form's barcode, typed into the search box by a USB scanner: that one application
  const scanned = /^8\d{8,10}$/.test(toEnglishDigits(q)) ? normalizeAppNo(q) : null;
  if (scanned) return { circularId, appNo: scanned };
  return {
    circularId,
    ...(f.seatId ? { seatId: f.seatId } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.waiting ? { payments: { some: { status: "PENDING", method: { in: ["BKASH", "NAGAD", "ROCKET"] } } } } : {}),
    ...(q ? { OR: [{ nameBn: { contains: q } }, { nameEn: { contains: q } }, { fatherName: { contains: q } }, ...(digits ? [{ appNo: { contains: digits } }, { phone: { contains: digits } }, { birthRegNo: { contains: digits } }] : [])] } : {}),
  };
}

const listSelect = {
  id: true, appNo: true, status: true, nameBn: true, nameEn: true, dateOfBirth: true, gender: true, religion: true, birthRegNo: true, prevSchool: true, prevClass: true,
  fatherName: true, motherName: true, phone: true, address: true, createdAt: true, seat: { select: { id: true, fee: true, class: { select: { nameBn: true, nameEn: true } } } },
  group: { select: { nameBn: true, nameEn: true } }, sscRoll: true, sscRegNo: true, sscBoard: true, sscYear: true, sscGpa: true,
  electiveSubjectIds: true, optionalSubjectId: true, // T10.9
  payments: { select: { method: true, status: true, purpose: true } },
} as const;

export async function listApplications(sdb: SchoolDb, circularId: number, f: ApplicationFilter) {
  const w = where(circularId, f);
  const [rows, total] = await Promise.all([
    sdb.admissionApplication.findMany({ where: w, orderBy: [{ id: "asc" }], skip: (f.page - 1) * APPLICATION_PAGE_SIZE, take: APPLICATION_PAGE_SIZE, select: listSelect }),
    sdb.admissionApplication.count({ where: w }),
  ]);
  return { rows, total, pages: Math.max(1, Math.ceil(total / APPLICATION_PAGE_SIZE)) };
}

/** For the Excel / PDF file: the same filter, every page (up to `max`). */
export async function allApplications(sdb: SchoolDb, circularId: number, f: ApplicationFilter, max: number) {
  const rows = await sdb.admissionApplication.findMany({ where: where(circularId, f), orderBy: [{ id: "asc" }], take: max + 1, select: listSelect });
  return { rows: rows.slice(0, max), more: rows.length > max };
}

const whoSelect = { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } as const;

/** One application for the office: everything, its payments (who checked them) and the decision. */
export async function applicationDetail(sdb: SchoolDb, circularId: number, id: number) {
  return sdb.admissionApplication.findFirst({
    where: { id, circularId },
    select: {
      ...fullSelect, decidedAt: true, decidedBy: { select: whoSelect },
      payments: { orderBy: { id: "desc" }, select: { id: true, method: true, status: true, amount: true, trxId: true, senderPhone: true, tranId: true, note: true, createdAt: true, verifiedAt: true, purpose: true, receiptId: true, verifiedBy: { select: whoSelect } } },
    },
  });
}

/** TrxIDs waiting for the office, per circular (the badge on the circular's page). */
export const waitingPayments = (sdb: SchoolDb, circularId: number) =>
  sdb.admissionPayment.count({ where: { status: "PENDING", method: { in: ["BKASH", "NAGAD", "ROCKET"] }, application: { circularId } } });

