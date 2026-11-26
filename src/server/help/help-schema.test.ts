import { describe, expect, it } from "vitest";
import { helpRequestHtml } from "@/server/pdf/templates/help-request";
import { helpCheckCode, type HelpRecord } from "./help-proof";
import { helpNumber, parseHelpForm, parseReply, parseStatus } from "./help-schema";

const record: HelpRecord = {
  number: "HR-2026-0007", school: { code: "demo", nameBn: "ডেমো স্কুল" }, requestedBy: "রহিম", createdAt: new Date("2026-11-27T04:00:00Z"),
  category: "LOGIN", subject: "লগইন হচ্ছে না", body: "শিক্ষক <b>লগইন</b> করতে পারছেন না।", contactPhone: "01711000001", status: "OPEN",
  replies: [{ at: new Date("2026-11-27T05:00:00Z"), fromPlatform: true, author: "সাপোর্ট", body: "দেখছি।" }],
};

describe("help requests (T6.16)", () => {
  it("the form: a kind, a subject, details", () => {
    const form = (o: Record<string, string>) => parseHelpForm((k) => ({ category: "FEES", subject: "ফি ভুল", body: "ফি-র হিসাব মিলছে না, দেখুন।", contactPhone: "", ...o })[k] ?? null);
    expect(form({})).toEqual({ ok: true, value: { category: "FEES", subject: "ফি ভুল", body: "ফি-র হিসাব মিলছে না, দেখুন।", contactPhone: "" } });
    expect(form({ category: "X" })).toEqual({ ok: false, error: "category" });
    expect(form({ subject: "a" })).toEqual({ ok: false, error: "subject" });
    expect(form({ body: "short" })).toEqual({ ok: false, error: "body" });
    expect(parseReply("  ")).toBeNull();
    expect(parseReply(" ঠিক আছে ")).toBe("ঠিক আছে");
    expect([parseStatus("RESOLVED"), parseStatus("x")]).toEqual(["RESOLVED", null]);
    expect(helpNumber(2026, 7)).toBe("HR-2026-0007");
  });

  it("the check code: the same record, the same code; one changed word, another code", () => {
    const code = helpCheckCode(record);
    expect(code).toMatch(/^[0-9A-F]{4}(-[0-9A-F]{4}){4}$/);
    expect(helpCheckCode({ ...record })).toBe(code);
    expect(helpCheckCode({ ...record, body: record.body + "!" })).not.toBe(code);
    expect(helpCheckCode({ ...record, replies: [{ ...record.replies[0], body: "না" }] })).not.toBe(code);
    expect(helpCheckCode({ ...record, status: "CLOSED" })).toBe(code); // the status isn't a word of the record
  });

  it("the PDF page: the facts, the answers, the code; text from forms escaped", () => {
    const labels = Object.fromEntries(["title", "number", "school", "requestedBy", "createdAt", "category", "subject", "phone", "status", "request", "answers", "none", "platform", "schoolSide", "checkCode", "checkHint", "printedAt"].map((k) => [k, `[${k}]`])) as never;
    const page = helpRequestHtml({ record, code: "ABCD-1234", fontCss: "", labels, when: (d) => d.toISOString(), category: "লগইন", status: "খোলা", printedAt: new Date("2026-11-28T00:00:00Z") });
    expect(page).toContain("HR-2026-0007");
    expect(page).toContain("ABCD-1234");
    expect(page).toContain("দেখছি।");
    expect(page).toContain("&lt;b&gt;লগইন&lt;/b&gt;");
    expect(page).not.toContain("<b>লগইন</b>");
  });
});
