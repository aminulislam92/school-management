// npm run test:db — the super admin and a school's logins (T6.15): log out everywhere, the admin
// role (never the last admin, staff only), a login's email/phone (unique in the school), a new
// admin with a temporary password; logged for the school; its admins told; another school's
// logins can't be reached; everywhere search.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { authenticate } from "@/server/auth/authenticate";
import { forSchool } from "@/server/db/school-db";
import { addSchoolAdmin, editLogin, findUsersEverywhere, logoutEverywhere, setAdminRole, tellSchoolAdmins } from "./school-users";

const run = Date.now().toString(36);
let S: number;
let other: number;
let superId: number;
const u: Record<string, number> = {};
const sdb = () => forSchool(S);

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `su-${run}`, nameBn: "সুপার টেস্ট", nameEn: "Super Test", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `su2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  superId = (await db.user.create({ data: { email: `su-sa-${run}@x.test`, roles: { create: [{ role: "SUPER_ADMIN" }] } } })).id;
  const user = async (key: string, schoolId: number, roles: ("ADMIN" | "TEACHER" | "GUARDIAN")[], extra: { email?: string; phone?: string } = {}) => {
    u[key] = (await db.user.create({ data: { schoolId, email: extra.email ?? `${key}-${run}@x.test`, phone: extra.phone, roles: { create: roles.map((role) => ({ role })) } } })).id;
  };
  await user("admin", S, ["ADMIN"]);
  await user("teacher", S, ["TEACHER"], { phone: "01711222001" });
  await user("guardian", S, ["GUARDIAN"]);
  await user("theirs", other, ["ADMIN"]);
});

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.notification.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.user.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.userRole.deleteMany({ where: { userId: superId } });
  await db.user.delete({ where: { id: superId } });
});

describe("the super admin and a school's logins (T6.15)", () => {
  it("log out everywhere: the version moves on; logged for the school as the platform", async () => {
    const before = (await db.user.findUniqueOrThrow({ where: { id: u.teacher } })).sessionVersion;
    expect(await logoutEverywhere(sdb(), S, u.teacher, superId)).toEqual({ ok: true });
    expect((await db.user.findUniqueOrThrow({ where: { id: u.teacher } })).sessionVersion).toBe(before + 1);
    expect(await db.auditLog.count({ where: { schoolId: S, userId: superId, action: "LOGOUT_ALL" } })).toBe(1);
    expect(await logoutEverywhere(sdb(), S, u.theirs, superId)).toEqual({ ok: false, error: "notFound" }); // another school's
  });

  it("the admin role: staff only; never the last admin", async () => {
    expect(await setAdminRole(sdb(), S, u.guardian, true, superId)).toEqual({ ok: false, error: "notStaff" });
    expect(await setAdminRole(sdb(), S, u.admin, false, superId)).toEqual({ ok: false, error: "lastAdmin" });
    expect(await setAdminRole(sdb(), S, u.teacher, true, superId)).toEqual({ ok: true });
    expect(await setAdminRole(sdb(), S, u.admin, false, superId)).toEqual({ ok: false, error: "noRoleLeft" }); // only role
    expect(await setAdminRole(sdb(), S, u.teacher, false, superId)).toEqual({ ok: true });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, userId: superId, entity: "User", entityId: String(u.teacher) }, orderBy: { id: "desc" } });
    expect(log.after).toEqual({ roles: "TEACHER" });
  });

  it("a login's email/phone: checked, unique in the school; the same email in another school is fine", async () => {
    expect(await editLogin(sdb(), S, u.teacher, { email: `admin-${run}@x.test`, phone: "" }, superId)).toEqual({ ok: false, error: "taken" });
    expect(await editLogin(sdb(), S, u.teacher, { email: "nope", phone: "" }, superId)).toEqual({ ok: false, error: "email" });
    expect(await editLogin(sdb(), S, u.teacher, { email: "", phone: "" }, superId)).toEqual({ ok: false, error: "required" });
    expect(await editLogin(sdb(), S, u.teacher, { email: ` Theirs-${run}@X.test `, phone: "০১৭১১২২২০০২" }, superId)).toEqual({ ok: true });
    expect(await db.user.findUniqueOrThrow({ where: { id: u.teacher }, select: { email: true, phone: true } })).toEqual({ email: `theirs-${run}@x.test`, phone: "01711222002" });
  });

  it("a new admin: a temporary password that works once (must be changed); logged without it", async () => {
    expect(await addSchoolAdmin(sdb(), S, { name: "", email: "a@b.co", phone: "" }, superId)).toEqual({ ok: false, error: "name" });
    expect(await addSchoolAdmin(sdb(), S, { name: "নতুন", email: "", phone: "" }, superId)).toEqual({ ok: false, error: "required" });
    const r = await addSchoolAdmin(sdb(), S, { name: "নতুন অ্যাডমিন", email: `new-${run}@x.test`, phone: "" }, superId);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const login = await authenticate({ identifier: `new-${run}@x.test`, password: r.tempPassword, schoolId: S });
    expect(login).toMatchObject({ ok: true, user: { roles: ["ADMIN"], mustChangePassword: true } });
    const logs = await db.auditLog.findMany({ where: { schoolId: S, action: "CREATE", entity: "User" } });
    expect(JSON.stringify(logs)).not.toContain(r.tempPassword);
  });

  it("the school's admins are told (bell)", async () => {
    await tellSchoolAdmins(sdb(), S, u.teacher, "reset");
    const n = await db.notification.findMany({ where: { schoolId: S, kind: "platform.userChanged" }, select: { userId: true, params: true } });
    expect(n.map((x) => x.userId)).toContain(u.admin);
    expect(n.map((x) => x.userId)).not.toContain(u.teacher);
    expect(n[0].params).toMatchObject({ what: "reset" });
  });

  it("everywhere: finds a login with its school; needs 3 characters", async () => {
    const found = await findUsersEverywhere(`theirs-${run}`);
    expect(found.map((x) => [x.id, x.school?.id])).toEqual(expect.arrayContaining([[u.teacher, S], [u.theirs, other]]));
    expect(await findUsersEverywhere("ab")).toEqual([]);
  });
});
