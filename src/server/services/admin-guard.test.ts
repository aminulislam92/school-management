import { describe, expect, it } from "vitest";
import { leavesNoAdmin } from "./admin-guard";

describe("leavesNoAdmin", () => {
  it("the only admin can't lose the role or be switched off", () => {
    expect(leavesNoAdmin([7], { userId: 7, roles: ["TEACHER"] })).toBe(true);
    expect(leavesNoAdmin([7], { userId: 7, active: false })).toBe(true);
    expect(leavesNoAdmin([7], { userId: 7, roles: ["ADMIN", "TEACHER"], active: false })).toBe(true);
  });

  it("the only admin may change other things (keep ADMIN, stay active)", () => {
    expect(leavesNoAdmin([7], { userId: 7, roles: ["ADMIN", "TEACHER"] })).toBe(false);
    expect(leavesNoAdmin([7], { userId: 7, active: true })).toBe(false);
  });

  it("with a second admin, either may step down", () => {
    expect(leavesNoAdmin([7, 9], { userId: 7, roles: ["TEACHER"] })).toBe(false);
    expect(leavesNoAdmin([7, 9], { userId: 9, active: false })).toBe(false);
  });

  it("changes to non-admins never matter here", () => {
    expect(leavesNoAdmin([7], { userId: 3, roles: [], active: false })).toBe(false);
  });
});
