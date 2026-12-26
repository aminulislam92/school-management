// T2.17: after saving a new staff member, the button pressed decides where to go — back to the list
// (the new one named there) or stay on an empty form for the next one. The database and the session
// are stand-ins here; createStaff itself is tested in staff.db.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); });
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/tenant", () => ({ getSchoolDb: async () => ({ school: { id: 1 }, sdb: {} }) }));
vi.mock("@/server/auth/dal", () => ({ assertPermission: async () => ({ id: 9 }) }));
vi.mock("@/server/students/photo", () => ({ removePhoto: vi.fn() }));
const createStaff = vi.fn(async () => ({ ok: true as const, staffId: 42 }));
vi.mock("./staff", () => ({ createStaff: () => createStaff(), createStaffLogin: vi.fn(), importStaff: vi.fn(), planStaffImport: vi.fn(), setStaffActive: vi.fn(), setStaffRoles: vi.fn(), updateStaff: vi.fn() }));

const { createStaffAction } = await import("./staff-actions");

const form = (then?: string, o: Record<string, string> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ nameBn: "রহিমা খাতুন", nameEn: "Rahima Khatun", designation: "সহকারী শিক্ষক", phone: "01711000301", ...o })) f.set(k, v);
  if (then) f.set("then", then);
  return f;
};

beforeEach(() => { redirect.mockClear(); createStaff.mockClear(); });

describe("after a new staff member is saved (T2.17)", () => {
  it("'save and back to the list' goes to the list, naming the new one", async () => {
    await expect(createStaffAction({}, form("list"))).rejects.toThrow("NEXT_REDIRECT /admin/staff?added=42");
  });
  it("no button named (Enter in a box) does the same", async () => {
    await expect(createStaffAction({}, form())).rejects.toThrow("NEXT_REDIRECT /admin/staff?added=42");
  });
  it("'save and add another' stays on the form, empty, and says who was saved", async () => {
    const r = await createStaffAction({}, form("another"));
    expect(redirect).not.toHaveBeenCalled();
    expect(r).toMatchObject({ added: { id: 42, name: "রহিমা খাতুন" } });
    expect(r.values).toBeUndefined();
  });
  it("a mistake keeps what was typed, whichever button", async () => {
    const r = await createStaffAction({}, form("another", { phone: "123" }));
    expect(createStaff).not.toHaveBeenCalled();
    expect(r.errors?.phone).toBeTruthy();
    expect(r.values?.nameBn).toBe("রহিমা খাতুন");
  });
});
