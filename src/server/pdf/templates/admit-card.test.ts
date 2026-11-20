import { afterAll, describe, expect, it } from "vitest";
import type { AdmitCardData, SeatPlanData } from "@/server/exams/admit-cards";
import { seatPlan } from "@/server/services/seat-plan";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { admitCardsHtml, type AdmitCardLabels } from "./admit-card";
import { seatPlanHtml, type SeatPlanLabels } from "./seat-plan";

const card = (roll: number, subjects = 8): AdmitCardData["cards"][number] => ({
  studentCode: `2026-${String(roll).padStart(4, "0")}`, nameBn: roll === 1 ? "<b>রহিম</b>" : `ছাত্র ${roll}`, nameEn: `S${roll}`,
  class: { id: 9, nameBn: "ষষ্ঠ শ্রেণি", nameEn: "Class Six", order: 9 }, section: "A", group: null, roll, photo: null,
  routine: Array.from({ length: subjects }, (_, i) => ({ code: String(101 + i), nameBn: `বিষয় ${i}`, nameEn: `S${i}`, date: i < 2 ? `2026-12-0${i + 1}` : null, start: i === 1 ? "14:00" : null, end: i === 1 ? "16:00" : null })),
});
const data = (cards: AdmitCardData["cards"]): AdmitCardData => ({
  school: { nameBn: "ডেমো স্কুল", nameEn: "Demo", eiin: "1", address: "", logo: null, signature: null },
  exam: { id: 1, name: "বার্ষিক পরীক্ষা", session: "2026", startDate: null, endDate: null }, sitting: { start: "10:00", end: "13:00" }, cards,
});
const labels = new Proxy({}, { get: (_t, k) => (k === "rules" ? ["[rule1]", "[rule2]"] : `[${String(k)}]`) }) as AdmitCardLabels;
const make = (d: AdmitCardData, fontCss = "") => admitCardsHtml({ data: d, labels, bn: true, fontCss, number: String, day: (ymd) => `day:${ymd}`, clock: (x) => `clock:${x}` });

const seatData = (): SeatPlanData => {
  const students = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, classKey: i < 30 ? 9 : 10, section: "A", roll: (i % 30) + 1, studentCode: `C${i}`, nameBn: `ছাত্র ${i}`, nameEn: `S${i}` }));
  const rooms = [{ name: "১০১", seats: 40 }, { name: "১০২", seats: 40 }];
  return { school: { nameBn: "ডেমো", nameEn: "Demo" }, exam: { id: 1, name: "বার্ষিক", session: "2026", startDate: null, endDate: null }, classes: [{ id: 9, nameBn: "ষষ্ঠ", nameEn: "Six" }, { id: 10, nameBn: "সপ্তম", nameEn: "Seven" }], rooms, mix: true, ...seatPlan(students, rooms, true, [9, 10]) };
};
const seatLabels = new Proxy({}, { get: (_t, k) => (k === "count" ? (n: number) => `${n} জন` : `[${String(k)}]`) }) as SeatPlanLabels;

describe("admit card HTML", () => {
  it("the student's routine with dates, 'later' for the rest; text escaped", () => {
    const h = make(data([card(1), card(2), card(3)]));
    for (const s of ["day:2026-12-01", "[noDate]", "বিষয় 7", "[rule2]", "বার্ষিক পরীক্ষা"]) expect(h).toContain(s);
    expect(h).toContain("&lt;b&gt;রহিম&lt;/b&gt;");
    expect(h.match(/class="sheet"/g)).toHaveLength(2); // 3 cards → 2 pages
  });
  it("the exam's usual time once; a subject's own time under its date (T9.2)", () => {
    const h = make(data([card(1)]));
    expect(h).toContain("[time]: <b>clock:10:00 – clock:13:00</b>");
    expect(h).toContain('<span class="t">clock:14:00 – clock:16:00</span>');
    expect(h.match(/class="t"/g)).toHaveLength(1);
    expect(make({ ...data([card(1)]), sitting: null })).not.toContain("[time]:");
  });
});

describe("seat plan HTML", () => {
  it("summary with roll ranges per room, then a door page per room", () => {
    const h = seatPlanHtml({ data: seatData(), labels: seatLabels, bn: true, fontCss: "", number: String, printed: "আজ" });
    expect(h).toContain("[room]: ১০১");
    expect(h).toContain("[room]: ১০২");
    expect(h.match(/class="page"/g)).toHaveLength(3);
    expect(h).toContain("ষষ্ঠ (A): [roll]");
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("admit card PDF (real browser)", () => {
  // several test files close their browsers at once: give it time (and end it if it hangs)
  afterAll(() => closePdfBrowser(), 30_000);
  it("two cards per A4 page, even with 16 subjects", async () => {
    const pdf = (await htmlToPdf(make(data([card(1, 16), card(2, 16), card(3, 16), card(4, 16)]), await pdfFontCss()))).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(2);
  }, 60_000);
});
