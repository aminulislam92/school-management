import { describe, expect, it } from "vitest";
import { StaffCertificateInput, staffCertificateValues } from "./staff-certificate-schema";

describe("staff certificate form (T13.6)", () => {
  it("the kind, a Bangla-digit last day, the purpose and conduct tidied", () => {
    expect(StaffCertificateInput.parse({ kind: "STAFF_EXPERIENCE", until: "২০২৫-১২-৩১", purpose: "  নতুন   চাকরি ", conduct: "" })).toEqual({
      kind: "STAFF_EXPERIENCE", until: "2025-12-31", purpose: "নতুন চাকরি", conduct: "",
    });
    expect(StaffCertificateInput.parse({ kind: "STAFF_SERVICE" })).toEqual({ kind: "STAFF_SERVICE", until: null, purpose: "", conduct: "" });
  });

  it("refuses a student kind, a bad day, too long texts", () => {
    for (const bad of [{ kind: "TC" }, { kind: "STAFF_SERVICE", until: "31-12-2025" }, { kind: "STAFF_SERVICE", purpose: "ক".repeat(101) }, { kind: "STAFF_SERVICE", conduct: "ক".repeat(61) }]) {
      expect([bad, StaffCertificateInput.safeParse(bad).success]).toEqual([bad, false]);
    }
  });

  it("reads the form", () => {
    const f = new FormData();
    f.set("kind", "STAFF_SERVICE");
    f.set("purpose", "ব্যাংক");
    expect(staffCertificateValues(f)).toEqual({ kind: "STAFF_SERVICE", until: "", purpose: "ব্যাংক", conduct: "" });
  });
});
