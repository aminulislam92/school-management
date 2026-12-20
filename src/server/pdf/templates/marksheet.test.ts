import { afterAll, describe, expect, it } from "vitest";
import type { MarksheetData } from "@/server/results/marksheet";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { marksheetHtml, type MarksheetLabels } from "./marksheet";

type Student = MarksheetData["students"][number];
const subject = (code: string, over: Partial<Student["subjects"][number]> = {}): Student["subjects"][number] =>
  ({
  code, nameBn: `বিষয় ${code}`, nameEn: `Subject ${code}`, fourth: false, extra: false, full: 100, obtained: 85, highest: null, letter: "A+", point: 5, failed: false, absent: false, missing: false, perExam: null, parts: null, papers: null, ...over,
  }) as Student["subjects"][number];
const student = (over: Partial<Student> = {}): Student => ({
  resultId: 1, studentCode: "2026-0001", nameBn: "রহিম উদ্দিন", nameEn: "Rahim Uddin", father: "<b>করিম</b>", mother: null,
  section: "A", roll: 1, group: null, gpa: 4.5, letter: "A", graded: true, passed: true, total: 450, fullMarks: 500, failedSubjects: 0, merit: 2, sectionMerit: 1, remark: null, attendance: null, rounded: false,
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
  ["title", "finalResult", "session", "student", "father", "mother", "studentId", "class", "section", "group", "roll", "sl", "code", "subject", "fullMarks", "obtained", "weightedNote", "grade", "point", "fourth", "absent", "leftOut", "missing", "total", "gpa", "letter", "result", "passed", "failed", "merit", "sectionMerit", "failedSubjects", "gradeTable", "marksRange", "classTeacher", "guardian", "headTeacher", "draft", "draftNote", "publishedOn", "eiin", "phone", "remark", "highest", "attendance", "attendanceDays", "roundingNote", "extraSubjects", "cq", "mcq", "practical", "subjectTotal"].map((k) => [k, `[${k}]`]),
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

  it("comment-only class: no grade or point, no grade table, the teacher's remark", () => {
    const h = make(data({ scale: [], students: [student({ graded: false, gpa: 0, letter: "—", remark: "ছবি আঁকায় খুব আগ্রহী।\nআরও পড়া দরকার।", subjects: [subject("101", { letter: "—", point: null })] })] }));
    expect(h).toContain('<p class="remark"><b>[remark]:</b> ছবি আঁকায় খুব আগ্রহী।\nআরও পড়া দরকার।</p>');
    expect(h).not.toContain('class="grades"');
    expect(h).not.toContain(">0.00<");
  });

  it("the class's highest marks, attendance and the rounding note when the result has them", () => {
    const h = make(data({ students: [student({ attendance: { attended: 180, absent: 10, leave: 2, days: 192, rate: 95 }, rounded: true, subjects: [subject("101", { highest: 97 }), subject("109", { highest: null })] })] }));
    expect(h).toContain("<th>[highest]</th>");
    expect(h).toContain('<td class="num">97</td>');
    expect(h).toContain('<td class="num">—</td>');
    expect(h).toContain('class="summary five"');
    expect(h).toContain("[attendance]</span><b class=\"num\">180</b> / 192 <small>[attendanceDays]</small><small> (95%)</small>");
    expect(h).toContain("[roundingNote]");
    const old = make(data()); // processed before: none of them
    expect(old).not.toContain("[highest]");
    expect(old).not.toContain("[attendance]");
    expect(old).not.toContain("[roundingNote]");
  });

  it("a subject the school doesn't count: its own table, not red, not in the failed list", () => {
    const h = make(data({ students: [student({ subjects: [subject("101"), subject("156", { extra: true, failed: true, letter: "F", point: 0 })] })] }));
    expect(h).toContain('<p class="extra-title">[extraSubjects]</p>');
    expect(h.split('<table class="marks">')).toHaveLength(3); // two tables
    expect(h).not.toContain('<tr class="fail">');
    expect(h).not.toContain("[failedSubjects]");
    expect(make(data())).not.toContain("[extraSubjects]");
  });

  it("CQ / MCQ / practical columns when the subjects are split into parts; none for written-only marks", () => {
    const sci = subject("127", { parts: { written: { obtained: 40, full: 50 }, mcq: { obtained: 20, full: 25 }, practical: { obtained: 22, full: 25 } } });
    const ban = subject("101", { parts: { written: { obtained: 55, full: 70 }, mcq: { obtained: 25, full: 30 } } });
    const h = make(data({ students: [student({ subjects: [ban, sci] })] }));
    for (const s of ["<th>[cq]</th>", "<th>[mcq]</th>", "<th>[practical]</th>", ">40</span>", "/50<", ">22</span>"]) expect(h).toContain(s);
    expect(h).toContain("<td>—</td>"); // Bangla has no practical
    const written = make(data({ students: [student({ subjects: [subject("101", { parts: { written: { obtained: 85, full: 100 } } })] })] }));
    expect(written).not.toContain("[cq]");
    const old = make(); // processed before parts were kept
    expect(old).not.toContain("[cq]");
  });

  it("Bangla 1st and 2nd paper: a row each with its own code, name and marks; the grade spans both", () => {
    const paper = (code: string, name: string, obtained: number) => ({ code, nameBn: name, nameEn: name, obtained, full: 100, absent: false, missing: false, parts: { written: { obtained: obtained - 20, full: 70 }, mcq: { obtained: 20, full: 30 } } });
    const ban = subject("101", { full: 200, obtained: 150, papers: [paper("101", "বাংলা প্রথম পত্র", 80), paper("102", "বাংলা দ্বিতীয় পত্র", 70)] });
    const h = make(data({ students: [student({ subjects: [ban, subject("109")] })] }));
    for (const s of ["বাংলা প্রথম পত্র", "বাংলা দ্বিতীয় পত্র", '<td class="code">102</td>', ">80</span>", ">70</span>", ">150</span>", "<th>[subjectTotal]</th>", 'rowspan="2"']) expect(h).toContain(s);
    expect(h).not.toContain(">বিষয় 101<"); // the papers' names, not the subject's
    const weighted = make(data({ weights: [{ examId: 1, exam: "Half", weight: 100 }], students: [student({ subjects: [{ ...ban, perExam: [{ examId: 1, obtained: 150, full: 200, absent: false, leftOut: false, missing: false }] }] })] }));
    expect(weighted).not.toContain("বাংলা প্রথম পত্র"); // a weighted final: one row a subject
    expect(make()).not.toContain("rowspan"); // one-paper subjects: plain rows
  });

  it("no remark → no remark box", () => {
    expect(make(data())).not.toContain('class="remark"');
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
  // several test files close their browsers at once: give it time (and end it if it hangs)
  afterAll(() => closePdfBrowser(), 30_000);

  it("one A4 page per student, even with many subjects", async () => {
    const many = Array.from({ length: 14 }, (_, i) => subject(String(101 + i)));
    const pdf = (await htmlToPdf(make(data({ students: [student({ subjects: many }), student({ resultId: 2, roll: 2 }), student({ resultId: 3, roll: 3 })] }), await pdfFontCss()))).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(3);
    expect(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)!.slice(1).map((n) => Math.round(Number(n)))).toEqual([595, 842]);
  }, 60_000);
});
