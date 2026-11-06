import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS } from "@/server/auth/permissions";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { ALL_FEATURES, FEATURE_OF, featureFor, featureSet } from "./plan-features";

describe("plan features", () => {
  it("each module gate names a real permission and a real module", () => {
    for (const [p, f] of Object.entries(FEATURE_OF)) {
      expect(ALL_PERMISSIONS).toContain(p);
      expect(PLAN_FEATURES).toContain(f);
    }
  });
  it("core stays core: students, staff, setup, notices, settings, audit, super admin", () => {
    for (const p of ["student.read", "student.write", "student.promote", "staff.manage", "user.manage", "academic.manage", "settings.manage", "notice.manage", "audit.read", "super.manage", "certificate.print"] as const) {
      expect(featureFor(p)).toBeNull();
    }
    expect(featureFor("fee.collect")).toBe("fees");
    expect(featureFor("sms.send")).toBe("sms");
    expect(featureFor("portal.view")).toBe("portal");
  });
  it("a plan's stored list: unknown keys and odd values ignored", () => {
    expect([...featureSet(["fees", "sms", "rocket"])]).toEqual(["fees", "sms"]);
    expect(featureSet(null).size).toBe(0);
    expect(featureSet("fees").size).toBe(0);
    expect(ALL_FEATURES.size).toBe(PLAN_FEATURES.length);
  });
});
