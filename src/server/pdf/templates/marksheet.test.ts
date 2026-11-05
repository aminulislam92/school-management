import { afterAll, describe, expect, it } from "vitest";
import type { MarksheetData } from "@/server/results/marksheet";
import { findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { marksheetHtml, type MarksheetLabels } from "./marksheet";

type Student = MarksheetData["students"][number];
const subject = (code: string, over: Partial<Student["subjects"][number]> = {}): Student["subjects"][number] => ({
  code, nameBn: `বিষয় ${code}`, nameEn: `Subject ${code}`, fourth: false, full: 100, obtained: 85, letter: "A+", point: 5, failed: false, absent: false, missing: false, perExam: null, ...over,
});
const student = (over: Partial<Student> = {}): Student => ({
  resultId: 1, studentCode: "2026-0001", nameBn: "রহিম উদ্দিন", nameEn: "Rahim Uddin", father: "<b>করিম</b>", mother: null,
  section: "A", roll: 1, group: null, gpa: 4.5, letter: "A", graded: true, passed: true, total: 450, fullMarks: 500, failedSubjects: 0, merit: 2, sectionMerit: 1,
  subjects: [subject("101"), subject("109", { obtained: 72, letter: "A", point: 4 })], ...over,
});
const data = (over: Partial<MarksheetData> = {}): MarksheetData => ({
  school: { nameBn: "ডেমো উচ্চ বিদ্যালয়", nameEn: "Demo High School", eiin: "123456", phone: null, address: "জামালপুর", logo: null, signature: null },
  batch: { id: 1, kind: "EXAM", session: "2026", class: { nameBn: "ষষ্ঠ শ্রেণি", nameEn: "Class Six" }, level: "SECONDARY", exam: "অর্ধবার্ষিক পরীক্ষা", publishedAt: new Date("2026-11-08T04:00:00Z"), draft: false },
  weights: null,
  scale: [{ min: 80, max: 100, letter: "A+", point: 5 }, { min: 0, max: 32.99, letter: "F", point: 0 }],
  students: [student()],
  ...over,
});
const labels = Object.fromEntries(
  ["title", "finalResult", "session", "student", "father", "mother", "studentId", "class", "section", "group", "roll", "sl", "code", "subject", "fullMarks", "obtained", "weightedNote", "grade", "point", "fourth", "absent", "leftOut", "missing", "total", "gpa", "letter", "result", "passed", "failed", "merit", "sectionMerit", "failedSubjects", "gradeTable", "marksRange", "classTeacher", "guardian", "headTeacher", "draft", "draftNote", "publishedOn", "eiin", "phone"].map((k) => [k, `[${k}]`]),
) as MarksheetLabels;
const make = (d = data(), fontCss = "") =>
  marksheetHtml({ data: d, labels, bn: true, fontCss, number: (n) => String(n), fixed2: (n) => n.toFixed(2), date: () => "৮ নভে ২০২৬" });

describe("marksheet HTML", () => {
  it("shows the student, every subject, GPA and merit; text is escaped; no draft once visible", () => {
    const h = make();
    for (const s of ["রহিম উদ্দিন", "বিষয় 101", "বিষয় 109", "4.50", "অর্ধবার্ষিক পরীক্ষা", "[publishedOn]: ৮ নভে ২০২৬", "80–100"]) expect(h).toContain(s);
    expect(h).toContain("&lt;b&gt;করিম&lt;/b&gt;");
    expect(h).not.toContain("[mother]"); // no mother on file → no row
    expect(h).not.toContain('class="draft"');
    expect(h).not.toContain("[weightedNote]");
  });

  it("draft stamp; failed subjects listed in red", () => {
    const h = make(data({ batch: { ...data().batch, draft: true }, students: [student({ passed: false, failedSubjects: 1, subjects: [subject("101", { failed: true, letter: "F", point: 0, absent: true })] })] }));
    expect(h).toContain('<div class="draft">[draft]</div>');
    expect(h).toContain("[draftNote]");
    expect(h).toContain('<tr class="fail">');
    expect(h).toContain("[failedSubjects]: বিষয় 101");
    expect(h).toContain("[absent]");
  });

  it("weighted final: one column per exam, with absent / left out", () => {
    const weights = [{ examId: 1, exam: "অর্ধবার্ষিক", weight: 30 }, { examId: 2, exam: "বার্ষিক", weight: 70 }];
    const h = make(data({
      batch: { ...data().batch, kind: "FINAL", exam: null }, weights,
      students: [student({ subjects: [subject("101", { obtained: 80, perExam: [{ examId: 1, obtained: 0, full: 0, absent: false, leftOut: true, missing: false }, { examId: 2, obtained: 80, full: 100, absent: false, leftOut: false, missing: false }] })] })],
    }));
    expect(h).toContain("অর্ধবার্ষিক<br>");
    expect(h).toContain("[finalResult]");
    expect(h).toContain("[leftOut]");
    expect(h).toContain("[weightedNote]");
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("marksheet PDF (real browser)", () => {
  afterAll(async () => {
    const g = globalThis as unknown as { __pdfBrowser?: Promise<{ close(): Promise<void> }> };
    await (await g.__pdfBrowser)?.close();
  });

  it("one A4 page per student, even with many subjects", async () => {
    const many = Array.from({ length: 14 }, (_, i) => subject(String(101 + i)));
    const pdf = (await htmlToPdf(make(data({ students: [student({ subjects: many }), student({ resultId: 2, roll: 2 }), student({ resultId: 3, roll: 3 })] }), await pdfFontCss()))).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(3);
    expect(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)!.slice(1).map((n) => Math.round(Number(n)))).toEqual([595, 842]);
  }, 60_000);
});
