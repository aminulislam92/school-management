import { afterAll, describe, expect, it } from "vitest";
import type { StaffIdCardData } from "@/server/staff/id-cards";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { staffIdCardsHtml, type StaffIdCardLabels } from "./staff-id-cards";

const card = (n: number, teacher = true): StaffIdCardData["cards"][number] => ({
  cardNo: `ST-${String(n).padStart(4, "0")}`, nameBn: n === 1 ? "<b>রহিমা</b>" : `শিক্ষক ${n}`, nameEn: `T${n}`, designation: teacher ? "সহকারী শিক্ষক" : "অফিস সহায়ক",
  teacher, indexNo: n === 1 ? "1234567" : null, mainSubject: teacher ? { nameBn: "গণিত", nameEn: "Mathematics" } : null, bloodGroup: "O+",
  joiningDate: "2012-03-01", dateOfBirth: "1985-05-14", phone: "01711000001", emergency: n === 1 ? { name: "করিম", relation: "স্বামী", phone: "01911000002" } : null,
  address: "মেলান্দহ, জামালপুর", photo: null, barcodeSvg: `<svg id="bar-${n}"></svg>`, qrSvg: '<svg id="qr"></svg>',
});
const data = (cards: StaffIdCardData["cards"]): StaffIdCardData => ({
  school: { code: "demo", nameBn: "ডেমো স্কুল", nameEn: "Demo School", eiin: "123456", phone: "01700000000", addressLine: null, upazila: null, district: "জামালপুর", logoUrl: null, signatureUrl: null, customDomain: null, logo: null, signature: null, website: "demo.example.com", address: "জামালপুর" },
  cards,
});
const labels = new Proxy({}, { get: (_t, k) => `[${String(k)}]` }) as StaffIdCardLabels;
const make = (d: StaffIdCardData, fontCss = "") => staffIdCardsHtml({ data: d, labels, bn: true, fontCss, formatDate: (ymd) => `date:${ymd}`, today: "2026-11-21", credit: "credit line" });

describe("staff ID card HTML", () => {
  it("front: title, name, designation, number, subject, blood, joined, issued; back: birth date, mobile, emergency, address, QR, return", () => {
    const [front, back] = make(data([card(1)])).split('class="card back');
    for (const s of ["[teacherTitle]", "&lt;b&gt;রহিমা&lt;/b&gt;", "সহকারী শিক্ষক", "[cardNo]</td><td>: ST-0001", "[indexNo]</td><td>: 1234567", "[subject]</td><td>: গণিত", "[blood]</td><td>: O+", "[joined]</td><td>: date:2012-03-01", "[issued]: date:2026-11-21", '<svg id="bar-1">']) expect(front).toContain(s);
    for (const s of ["[dateOfBirth]</td><td>: date:1985-05-14", "[mobile]</td><td>: 01711000001", "করিম (স্বামী), 01911000002", "মেলান্দহ", '<svg id="qr">', "[ifFound]", "demo.example.com", "credit line"]) expect(back).toContain(s);
  });

  it("other staff: their own title and colour, no subject; lines with nothing are left out", () => {
    const h = make(data([card(2, false)]));
    expect(h).toContain("[staffTitle]");
    expect(h).toContain('class="card front staff"');
    expect(h).not.toContain("[subject]");
    expect(h).not.toContain("[indexNo]");
    expect(h).not.toContain("[emergency]");
  });

  it("each front right above its own back; 5 per page", () => {
    const h = make(data(Array.from({ length: 6 }, (_, i) => card(i + 1))));
    expect(h.match(/class="sheet"/g)).toHaveLength(2);
    const pairs = h.split('class="pair"').slice(1);
    expect(pairs).toHaveLength(6);
    expect(pairs[0]).toMatch(/class="card front"[\s\S]*ST-0001[\s\S]*class="card back"/);
    expect(pairs[0]).not.toContain("ST-0002");
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("staff ID card PDF (real browser)", () => {
  afterAll(() => closePdfBrowser(), 30_000);
  it("6 cards: two A4 landscape pages", async () => {
    const pdf = (await htmlToPdf(make(data(Array.from({ length: 6 }, (_, i) => card(i + 1, i % 2 === 0))), await pdfFontCss()), { landscape: true })).toString("latin1");
    expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(2);
  }, 60_000);
});
