import { afterAll, describe, expect, it } from "vitest";
import type { RoutinePrint } from "@/server/academic/routine-print";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { classRoutineHtml, type ClassRoutineLabels } from "./class-routine";

const labels: ClassRoutineLabels = {
  title: "[title]", teacherTitle: "[teacher title]", day: "[day]", period: (n) => `[p${n}]`, break: "[break]",
  shift: { MORNING: "[morning]", DAY: "[day shift]" }, classTeacher: "[ct]", head: "[head]", printed: "[printed]", room: "[room]", free: "[free]",
  days: { SAT: "শনি", SUN: "রবি", MON: "সোম", TUE: "মঙ্গল", WED: "বুধ", THU: "বৃহঃ", FRI: "শুক্র" },
};
const subject = (nameBn: string, code: string) => ({ nameBn, nameEn: nameBn, code });
const data: RoutinePrint = {
  days: ["SUN", "MON"],
  sheets: [
    {
      kind: "section", cls: { nameBn: "ষষ্ঠ শ্রেণি", nameEn: "Six" }, section: "ক", shift: "MORNING", session: "2026", classTeacher: { nameBn: "রহিমা", nameEn: "Rahima" },
      periods: [{ periodNo: 1, start: "08:00", end: "08:40" }, { periodNo: 2, start: "08:40", end: "09:20" }, { periodNo: 3, start: "09:40", end: "10:20" }],
      cells: { "SUN:1": { subject: subject("বাংলা", "101"), teacher: { nameBn: "করিম", nameEn: "Karim" }, room: "১০১" }, "MON:3": { subject: subject("গণিত", "109"), teacher: null, room: null } },
    },
    { kind: "teacher", teacher: { nameBn: "করিম", nameEn: "Karim", designation: "সহকারী শিক্ষক" }, byDay: { SUN: [{ start: "08:00", end: "08:40", cls: { nameBn: "ষষ্ঠ শ্রেণি", nameEn: "Six" }, section: "ক", subject: subject("বাংলা", "101"), room: null }], MON: [] } },
  ],
};
const make = (fontCss = "") => classRoutineHtml({ data, school: { nameBn: "ডেমো স্কুল", nameEn: "Demo" }, labels, bn: true, fontCss, time: (x) => x, printed: "today" });

describe("class routine PDF (HTML)", () => {
  it("a section: days down, periods across with their times, a break where the times leave a gap", () => {
    const h = make();
    expect(h).toContain("[p1]<span class=\"t\">08:00–08:40</span>");
    expect(h.match(/<th class="brk">/g)).toHaveLength(1); // between 09:20 and 09:40 only
    expect(h).toContain('rowspan="2"');
    expect(h).toContain("বাংলা</span><span class=\"tc\">করিম</span><span class=\"rm\">[room]: ১০১</span>");
    expect(h).toContain("ষষ্ঠ শ্রেণি — ক · [morning] · 2026 · [ct]: রহিমা");
    expect(h.match(/class="free">—/g)).toHaveLength(4); // 2 days × 3 periods − 2 filled
  });

  it("a teacher's week: by day and time; a day without classes says so", () => {
    const h = make();
    expect(h).toContain("[teacher title]");
    expect(h).toContain("<b>08:00–08:40</b> ষষ্ঠ শ্রেণি ক · বাংলা");
    expect(h).toContain('<span class="free">[free]</span>');
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("class routine PDF (real browser)", () => {
  afterAll(() => closePdfBrowser(), 30_000);
  it("a page per sheet, A4 landscape", async () => {
    const pdf = (await htmlToPdf(make(await pdfFontCss()), { landscape: true })).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(2);
    expect(pdf).toMatch(/\/MediaBox \[0 0 84[12][.\d]* 59[45]/);
  }, 60_000);
});
