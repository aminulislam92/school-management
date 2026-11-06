import { describe, expect, it } from "vitest";
import { DEFAULT_SMS_TEMPLATES } from "@/server/school-defaults";
import { parseTemplateForm, TEMPLATE_KEYS, templateErrors } from "./template-schema";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("SMS templates", () => {
  it("every built-in text passes its own rules", () => {
    for (const key of TEMPLATE_KEYS) {
      const d = DEFAULT_SMS_TEMPLATES.find((t) => t.key === key)!;
      expect([key, templateErrors(d.bodyBn, key), templateErrors(d.bodyEn, key)]).toEqual([key, null, null]);
    }
  });

  it("refuses: empty, too long, a variable this kind doesn't have, broken braces", () => {
    expect(templateErrors("  ", "ABSENT")).toBe("required");
    expect(templateErrors("অ".repeat(401), "ABSENT")).toBe("long");
    expect(templateErrors("{student_name} বকেয়া {amount}", "ABSENT")).toBe("vars:{amount}");
    expect(templateErrors("{studnt_name} এসেছে", "ABSENT")).toBe("vars:{studnt_name}");
    expect(templateErrors("{student_name অনুপস্থিত", "ABSENT")).toBe("braces");
    expect(templateErrors("student_name} অনুপস্থিত", "ABSENT")).toBe("braces");
    expect(templateErrors("টানা {days} দিন", "ABSENT_STREAK")).toBeNull();
  });

  it("reads the form; OTP is not editable", () => {
    expect(parseTemplateForm(form({ key: "RECEIPT", bodyBn: " {amount} টাকা পেয়েছি। ", bodyEn: "Got Tk {amount}." }))).toEqual({ ok: true, data: { key: "RECEIPT", bodyBn: "{amount} টাকা পেয়েছি।", bodyEn: "Got Tk {amount}." } });
    expect(parseTemplateForm(form({ key: "OTP", bodyBn: "{code}", bodyEn: "{code}" }))).toEqual({ ok: false, errors: { form: "key" } });
    expect(parseTemplateForm(form({ key: "RESULT", bodyBn: "", bodyEn: "{amount}" }))).toEqual({ ok: false, errors: { bodyBn: "required", bodyEn: "vars:{amount}" } });
  });
});
