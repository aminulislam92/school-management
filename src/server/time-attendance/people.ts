// Who is who on the machines (T23.3; the rules: people-rules.ts). Every studying student and
// active staff member gets a PIN (never reused); each machine gets the people it is for (its
// audience) — only the changes, as commands it collects (adms-server.ts). Someone who left, or
// isn't for that machine any more, is taken off it. What a machine reports back (a card tapped
// on it, a finger, face or palm enrolled) is written to the person. Cards are unique in a school.
// Always through `sdb` (the scheduler passes the machine's own school).
import "server-only";
import type { DeviceAudience } from "@prisma/client";
import { audit } from "@/server/audit";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { deleteCommand, diffUsers, machineName, nextPin, parseMachineRecords, userCommand, type MachineUser } from "./people-rules";
import { dropLeavers, forgetOnDevice, templateCommandsFor } from "./bio-sync";

/** A PIN for every studying student and active staff member who has none yet. How many were given. */
export async function ensureIdentities(sdb: SchoolDb, schoolId: number): Promise<number> {
  const [staff, students, have] = await Promise.all([
    sdb.staff.findMany({ where: { isActive: true, attendanceIdentity: null }, orderBy: { id: "asc" }, select: { id: true } }),
    sdb.student.findMany({ where: { status: "ACTIVE", attendanceIdentity: null }, orderBy: { id: "asc" }, select: { id: true } }),
    sdb.attendanceIdentity.findMany({ select: { pin: true } }),
  ]);
  if (!staff.length && !students.length) return 0;
  const used = have.map((h) => h.pin);
  let sp = nextPin(used, "staff");
  let tp = nextPin(used, "student");
  const rows = [...staff.map((s) => ({ schoolId, staffId: s.id, pin: sp++ })), ...students.map((s) => ({ schoolId, studentId: s.id, pin: tp++ }))];
  return (await sdb.attendanceIdentity.createMany({ data: rows, skipDuplicates: true })).count;
}

/** The people a machine is for, as it should have them. */
export async function wantedOn(sdb: SchoolDb, audience: DeviceAudience): Promise<MachineUser[]> {
  const rows = await sdb.attendanceIdentity.findMany({
    where: {
      OR: [
        ...(audience !== "STUDENTS" ? [{ staff: { isActive: true } }] : []),
        ...(audience !== "STAFF" ? [{ student: { status: "ACTIVE" as const } }] : []),
      ],
    },
    orderBy: { pin: "asc" },
    select: { pin: true, cardNo: true, staff: { select: { nameEn: true } }, student: { select: { nameEn: true } } },
  });
  return rows.map((r) => ({ pin: r.pin, name: machineName(r.staff?.nameEn ?? r.student?.nameEn ?? ""), cardNo: r.cardNo }));
}

/** One machine brought up to date: the changes queued as commands, and noted as sent. */
export async function syncDevice(sdb: SchoolDb, schoolId: number, deviceId: number): Promise<{ put: number; removed: number; templates: number }> {
  const device = await sdb.attendanceDevice.findFirst({ where: { id: deviceId, isActive: true }, select: { id: true, audience: true } });
  if (!device) return { put: 0, removed: 0, templates: 0 };
  const [want, sent] = await Promise.all([wantedOn(sdb, device.audience), sdb.deviceUser.findMany({ where: { deviceId }, select: { pin: true, name: true, cardNo: true } })]);
  const { put, remove } = diffUsers(want, sent);
  // T23.4: people taken off drop their templates with them; the others get the ones they lack (after the users)
  await forgetOnDevice(sdb, deviceId, remove);
  const bio = await templateCommandsFor(sdb, schoolId, deviceId, want.map((w) => w.pin));
  if (!put.length && !remove.length && !bio.commands.length) return { put: 0, removed: 0, templates: 0 };
  await sdb.$transaction(async (tx) => {
    const cmds = [...put.map(userCommand), ...remove.map(deleteCommand), ...bio.commands];
    for (let i = 0; i < cmds.length; i += 500) await tx.deviceCommand.createMany({ data: cmds.slice(i, i + 500).map((command) => ({ schoolId, deviceId, command })) });
    for (const u of put) await tx.deviceUser.upsert({ where: { deviceId_pin: { deviceId, pin: u.pin } }, create: { schoolId, deviceId, ...u }, update: { name: u.name, cardNo: u.cardNo } });
    if (remove.length) await tx.deviceUser.deleteMany({ where: { deviceId, pin: { in: remove } } });
  });
  await bio.mark();
  return { put: put.length, removed: remove.length, templates: bio.commands.length };
}

/** Every switched-on machine of a school (new PINs first). */
export async function syncSchool(schoolId: number) {
  const sdb = forSchool(schoolId);
  const given = await ensureIdentities(sdb, schoolId);
  await dropLeavers(sdb); // T23.4: the templates of people who left go
  const devices = await sdb.attendanceDevice.findMany({ where: { isActive: true }, select: { id: true } });
  let put = 0;
  let removed = 0;
  for (const d of devices) {
    const r = await syncDevice(sdb, schoolId, d.id);
    put += r.put;
    removed += r.removed;
  }
  return { given, put, removed };
}

/** "Send everything again" (a machine was emptied or replaced): forget what it was sent, and send. */
export async function resendAll(sdb: SchoolDb, schoolId: number, deviceId: number, actorId: number) {
  const device = await sdb.attendanceDevice.findFirst({ where: { id: deviceId }, select: { id: true, name: true } });
  if (!device) return null;
  await sdb.deviceUser.deleteMany({ where: { deviceId } });
  await sdb.deviceTemplate.deleteMany({ where: { deviceId } }); // T23.4: its fingers and faces go again too
  await sdb.deviceCommand.deleteMany({ where: { deviceId, doneAt: null } }); // old ones would only repeat
  await audit(sdb, { schoolId, userId: actorId, action: "RESET", entity: "AttendanceDevice", entityId: deviceId, after: { name: device.name, sent: "all again" } });
  await ensureIdentities(sdb, schoolId);
  return syncDevice(sdb, schoolId, deviceId);
}

/** What a machine reports about people: a card tapped on it (kept when no one else in the school
 *  has it — then sent to the other machines), fingers, faces and palms enrolled. */
export async function applyMachineRecords(schoolId: number, deviceId: number, body: string) {
  const sdb = forSchool(schoolId);
  const events = parseMachineRecords(body);
  if (!events.length) return 0;
  const ids = await sdb.attendanceIdentity.findMany({ where: { pin: { in: [...new Set(events.map((e) => e.pin))] } }, select: { id: true, pin: true, cardNo: true } });
  const byPin = new Map(ids.map((i) => [i.pin, i]));
  let n = 0;
  for (const e of events) {
    const id = byPin.get(e.pin);
    if (!id) continue;
    if (e.kind === "bio") {
      n += (await sdb.attendanceIdentity.updateMany({ where: { id: id.id }, data: e.what === "finger" ? { hasFinger: true } : e.what === "face" ? { hasFace: true } : { hasPalm: true } })).count;
    } else if (e.cardNo && e.cardNo !== id.cardNo) {
      const taken = await sdb.attendanceIdentity.findFirst({ where: { cardNo: e.cardNo, id: { not: id.id } }, select: { id: true } });
      if (taken) continue; // another person's card: ours stays
      await sdb.attendanceIdentity.updateMany({ where: { id: id.id }, data: { cardNo: e.cardNo } });
      // this machine has it already
      await sdb.deviceUser.updateMany({ where: { deviceId, pin: e.pin }, data: { cardNo: e.cardNo } });
      id.cardNo = e.cardNo;
      n++;
    }
  }
  return n;
}

// ── The people page ─────────────────────────────────────────────────────

export type PeopleFilter = { who: "staff" | "students"; classId: number | null; sectionId: number | null; pending: boolean };

/** The people with their PIN, card and what they enrolled; students of the current session by class and section. */
export async function listPeople(sdb: SchoolDb, f: PeopleFilter) {
  const pendingWhere = f.pending ? { hasFinger: false, hasFace: false, hasPalm: false, cardNo: null } : {};
  if (f.who === "staff") {
    const rows = await sdb.attendanceIdentity.findMany({
      where: { staff: { isActive: true }, ...pendingWhere },
      orderBy: { pin: "asc" },
      select: { id: true, pin: true, cardNo: true, hasFinger: true, hasFace: true, hasPalm: true, staff: { select: { nameBn: true, nameEn: true, designation: true } } },
    });
    return rows.map((r) => ({ id: r.id, pin: r.pin, cardNo: r.cardNo, hasFinger: r.hasFinger, hasFace: r.hasFace, hasPalm: r.hasPalm, nameBn: r.staff?.nameBn ?? null, nameEn: r.staff?.nameEn ?? "", place: r.staff?.designation ?? "", roll: null as number | null }));
  }
  const enrolled = await sdb.enrollment.findMany({
    where: { status: "ACTIVE", session: { isCurrent: true }, ...(f.classId ? { classId: f.classId } : {}), ...(f.sectionId ? { sectionId: f.sectionId } : {}), student: { status: "ACTIVE" } },
    orderBy: [{ class: { order: "asc" } }, { section: { name: "asc" } }, { roll: "asc" }],
    select: { roll: true, class: { select: { nameBn: true } }, section: { select: { name: true } }, student: { select: { nameBn: true, nameEn: true, attendanceIdentity: { select: { id: true, pin: true, cardNo: true, hasFinger: true, hasFace: true, hasPalm: true } } } } },
    take: 3000,
  });
  return enrolled
    .filter((e) => e.student.attendanceIdentity && (!f.pending || (!e.student.attendanceIdentity.hasFinger && !e.student.attendanceIdentity.hasFace && !e.student.attendanceIdentity.hasPalm && !e.student.attendanceIdentity.cardNo)))
    .map((e) => {
      const i = e.student.attendanceIdentity!;
      return { id: i.id, pin: i.pin, cardNo: i.cardNo, hasFinger: i.hasFinger, hasFace: i.hasFace, hasPalm: i.hasPalm, nameBn: e.student.nameBn, nameEn: e.student.nameEn, place: `${e.class.nameBn} · ${e.section.name}`, roll: e.roll };
    });
}

export type CardResult = { ok: true } | { ok: false; error: "taken" | "notFound" };

/** One person's card (null: none). Another person's card is refused. Audited. */
export async function setCard(sdb: SchoolDb, schoolId: number, identityId: number, cardNo: string | null, actorId: number): Promise<CardResult> {
  const id = await sdb.attendanceIdentity.findFirst({ where: { id: identityId }, select: { id: true, pin: true, cardNo: true } });
  if (!id) return { ok: false, error: "notFound" };
  if (id.cardNo === cardNo) return { ok: true };
  if (cardNo && (await sdb.attendanceIdentity.findFirst({ where: { cardNo, id: { not: id.id } }, select: { id: true } }))) return { ok: false, error: "taken" };
  await sdb.$transaction(async (tx) => {
    await tx.attendanceIdentity.updateMany({ where: { id: id.id }, data: { cardNo } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AttendanceIdentity", entityId: id.id, before: { pin: id.pin, card: id.cardNo }, after: { pin: id.pin, card: cardNo } });
  });
  return { ok: true };
}

/** A whole card list at once: every PIN must be the school's and no card another person's; then all saved. */
export async function importCards(sdb: SchoolDb, schoolId: number, rows: readonly { line: number; pin: number; cardNo: string | null }[], actorId: number) {
  const ids = await sdb.attendanceIdentity.findMany({ select: { id: true, pin: true, cardNo: true } });
  const byPin = new Map(ids.map((i) => [i.pin, i]));
  const listed = new Set(rows.map((r) => r.pin));
  const bad: { line: number; why: "unknownPin" | "taken" }[] = [];
  for (const r of rows) {
    if (!byPin.has(r.pin)) bad.push({ line: r.line, why: "unknownPin" });
    // a card someone not in this list has now
    else if (r.cardNo && ids.some((i) => i.cardNo === r.cardNo && i.pin !== r.pin && !listed.has(i.pin))) bad.push({ line: r.line, why: "taken" });
  }
  if (bad.length) return { ok: false as const, lines: bad };
  const changes = rows.filter((r) => byPin.get(r.pin)!.cardNo !== r.cardNo);
  if (!changes.length) return { ok: true as const, changed: 0 };
  await sdb.$transaction(async (tx) => {
    // free the cards that move between people first (the unique index), then set them
    await tx.attendanceIdentity.updateMany({ where: { pin: { in: changes.map((c) => c.pin) } }, data: { cardNo: null } });
    for (const c of changes) if (c.cardNo) await tx.attendanceIdentity.updateMany({ where: { pin: c.pin }, data: { cardNo: c.cardNo } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "AttendanceIdentity", entityId: schoolId, after: { cards: changes.length } });
  });
  return { ok: true as const, changed: changes.length };
}

/** Punches whose PIN is nobody's in this school (enrolled on the machine by hand?): the PIN, how many, the last. */
export async function unmatchedPunches(sdb: SchoolDb) {
  const pins = (await sdb.attendanceIdentity.findMany({ select: { pin: true } })).map((p) => String(p.pin));
  const rows = await sdb.attendancePunch.groupBy({ by: ["pin"], where: { pin: { notIn: pins.length ? pins : ["-"] } }, _count: { _all: true }, _max: { punchedAt: true }, orderBy: { _max: { punchedAt: "desc" } }, take: 50 });
  return rows.map((r) => ({ pin: r.pin, count: r._count._all, last: r._max.punchedAt }));
}
