// T1.22: after changing the password, each user lands on their own profile page.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/tenant", () => ({ getCurrentSchool: vi.fn(), getTenantHost: vi.fn() }));
const { profilePathFor } = await import("./dal");

describe("one's own profile page", () => {
  it("staff to /admin/my-profile, families and students to /portal/profile, the super admin to /super/profile", () => {
    expect(profilePathFor(["TEACHER"])).toBe("/admin/my-profile");
    expect(profilePathFor(["ADMIN"])).toBe("/admin/my-profile");
    expect(profilePathFor(["OFFICE_STAFF"])).toBe("/admin/my-profile");
    expect(profilePathFor(["GUARDIAN"])).toBe("/portal/profile");
    expect(profilePathFor(["STUDENT"])).toBe("/portal/profile");
    expect(profilePathFor(["SUPER_ADMIN"])).toBe("/super/profile");
  });
});
