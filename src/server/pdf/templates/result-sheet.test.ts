import { afterAll, describe, expect, it } from "vitest";
import type { BatchDetail } from "@/server/results/review";
import type { SheetData } from "@/server/results/sheets-data";
import { failedList, meritList, tabulation } from "@/server/results/sheets";
import { findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { resultSheetHtml, type ResultSheetLabels } from "./result-sheet";

type Result = BatchDetail["results"][number];
const result = (id: number, passed: boolean, name = `ছাত্র ${id}`): Result =>
  ({
    id, gpa: passed ? 4.5 : 0, letterGrade: passed ? "A" : "F", isPassed: passed, totalMarks: 300, failedSubjects: passed ? 0 : 1, meritPosition: id,
    details: { graded: true, uncapped: null, fullMarks: 300, sectionPosition: id, subjects: Array.from({ length: 12 }, (_, i) => ({ key: String(i), code: String(101 + i), nameBn: `বিষয় ${i}`, nameEn: `S${i}`, kind: "COMPULSORY", obtained: 70, full: 100, percent: 70, letter: passed || i ? "A" : "F", point: 4, failed: !passed && i === 0, failedParts: [], absent: false, missing: false })) },
    enrollment: { id, roll: id, section: { id: 1, name: "A" }, student: { id, studentCode: `2026-${String(id).padStart(4, "0")}`, nameBn: name, nameEn: `S${id}` } },
  }) as unknown as Result;
const data = (results: Result[], draft = false): SheetData =>
  ({
    d: { batch: { id: 1, kind: "EXAM", session: { name: "2026" }, class: { nameBn: "ষষ্ঠ শ্রেণি", nameEn: "Class Six" }, exam: { name: "অর্ধবার্ষিক" } }, sections: [], shownSection: null, results },
    school: { nameBn: "ডেমো স্কুল", nameEn: "Demo", eiin: "1", address: "", logo: null, signature: null },
    section: null, draft, tabulation: tabulation(results), merit: meritList(results), failed: failedList(results),
  }) as unknown as SheetData;
const labels = new Proxy({}, { get: (_t, k) => (k === "titles" ? { tabulation: "[tab]", merit: "[merit]", failed: "[failed]" } : `[${String(k)}]`) }) as ResultSheetLabels;
const make = (kind: "tabulation" | "merit" | "failed", d: SheetData, fontCss = "") =>
  resultSheetHtml({ kind, data: d, labels, bn: true, fontCss, number: String, fixed2: (n) => n.toFixed(2), printed: "৫ নভে" });

describe("result sheet HTML", () => {
  const d = data([result(1, true, "<i>রহিম</i>"), result(2, false)]);
  it("tabulation: a column per subject, every student, landscape; text escaped", () => {
    const h = make("tabulation", d);
    expect(h).toContain("A4 landscape");
    expect(h).toContain("বিষয় 11");
    expect(h).toContain("&lt;i&gt;রহিম&lt;/i&gt;");
    expect(h).not.toContain("[draft]");
  });
  it("merit has only who passed; failed only who failed, with the subject", () => {
    expect(make("merit", d)).toContain("2026-0001");
    expect(make("merit", d)).not.toContain("2026-0002");
    const f = make("failed", d);
    expect(f).toContain("2026-0002");
    expect(f).toContain("বিষয় 0");
    expect(f).not.toContain("2026-0001");
  });
  it("draft mark and the empty message", () => {
    expect(make("merit", data([result(1, false)], true))).toContain('<span class="draft">[draft]</span>');
    expect(make("merit", data([result(1, false)]))).toContain('<p class="empty">[none]</p>');
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("result sheet PDF (real browser)", () => {
  afterAll(async () => {
    const g = globalThis as unknown as { __pdfBrowser?: Promise<{ close(): Promise<void> }> };
    await (await g.__pdfBrowser)?.close();
  });
  it("a long tabulation runs over landscape pages", async () => {
    const many = Array.from({ length: 60 }, (_, i) => result(i + 1, i % 3 !== 0));
    const pdf = (await htmlToPdf(make("tabulation", data(many), await pdfFontCss()))).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)!.length).toBeGreaterThan(1);
    expect(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)!.slice(1).map((n) => Math.round(Number(n)))).toEqual([842, 595]);
  }, 60_000);
});
