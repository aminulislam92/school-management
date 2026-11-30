import { afterAll, describe, expect, it } from "vitest";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { lessonPlansHtml, type LessonPlansPdfLabels } from "./lesson-plans";

const labels = new Proxy({}, { get: (_t, k) => `[${String(k)}]` }) as LessonPlansPdfLabels;
const plan = (i: number, kind: "DAILY" | "WEEKLY" = "DAILY") => ({
  id: i, kind, date: `2026-12-0${(i % 6) + 1}`, topic: i === 1 ? "<script>ভগ্নাংশ</script>" : `অধ্যায় ${i}`,
  outcomes: "দুটি ভগ্নাংশ যোগ করতে পারবে।\nউদাহরণ দিতে পারবে।", method: "আলোচনা, দলগত কাজ ".repeat(i % 3 + 1), materials: null, assessment: "অনুশীলনী ৩.২",
  subject: { code: String(100 + i), nameBn: `বিষয় ${i}`, nameEn: `S${i}` }, teacher: i % 2 ? { nameBn: "শাহনাজ", nameEn: "Shahnaz" } : null,
});
const make = (plans: ReturnType<typeof plan>[], o: { signature?: string | null; fontCss?: string } = {}) =>
  lessonPlansHtml({
    school: { nameBn: "ডেমো স্কুল", nameEn: "Demo", address: "ঢাকা", logo: null, signature: o.signature ?? null },
    section: "ষষ্ঠ — ক", weekLabel: "২৮ নভে. – ৪ ডিসে.", plans, day: (ymd) => `day:${ymd}`, labels, bn: true, fontCss: o.fontCss ?? "", printed: "আজ",
  });

describe("weekly lesson plan HTML (T15.6)", () => {
  it("a row per plan; 'whole week' for a weekly one; text escaped; the head's place to sign", () => {
    const h = make([plan(1), plan(2, "WEEKLY")]);
    expect(h).toContain("&lt;script&gt;ভগ্নাংশ&lt;/script&gt;");
    expect(h).toContain("day:2026-12-02");
    expect(h).toContain("<td>[wholeWeek]</td>");
    expect(h).toContain("শাহনাজ");
    expect(h).toContain("[head]");
    expect(h.match(/<tr>/g)).toHaveLength(3); // header + 2
    expect(h).not.toContain("<img");
  });
  it("the signature image when the school has one; a note when nothing is published", () => {
    expect(make([], { signature: "data:image/png;base64,AAAA" })).toContain('<img src="data:image/png;base64,AAAA"');
    expect(make([])).toContain("[none]");
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("weekly lesson plan PDF (real browser)", () => {
  afterAll(() => closePdfBrowser(), 30_000);
  it("a usual week (12 subjects) fits one or two A4 landscape pages", async () => {
    const pdf = (await htmlToPdf(make(Array.from({ length: 12 }, (_, i) => plan(i + 1)), { fontCss: await pdfFontCss() }), { landscape: true })).toString("latin1");
    const pages = pdf.match(/\/Type \/Page\b(?!s)/g)?.length ?? 0;
    expect(pages).toBeGreaterThanOrEqual(1);
    expect(pages).toBeLessThanOrEqual(2);
  }, 60_000);
});
