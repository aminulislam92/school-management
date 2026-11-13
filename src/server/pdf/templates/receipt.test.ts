import { afterAll, describe, expect, it } from "vitest";
import type { ReceiptData } from "@/server/fees/receipts";
import { closePdfBrowser, findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { code128Svg, qrSvg } from "../barcode";
import { A4_HALF_LINES, receiptHtml, type ReceiptExtras, type ReceiptLabels } from "./receipt";

const data = (over: Partial<ReceiptData["payment"]> = {}): ReceiptData => ({
  statement: {
    items: [
      { kind: "monthly", type: "FEE", feeType: { nameBn: "মাসিক বেতন", nameEn: "Tuition" }, title: "", from: { year: 2026, month: 1 }, to: { year: 2026, month: 10 }, count: 10, each: "65.00", amount: "650.00" },
      { kind: "monthly", type: "LATE_FEE", feeType: { nameBn: "মাসিক বেতন", nameEn: "Tuition" }, title: "", from: { year: 2026, month: 9 }, to: { year: 2026, month: 10 }, count: 2, each: null, amount: "70.00" },
      { kind: "single", type: "DISCOUNT", title: "<script>alert(1)</script>", amount: "-20.00" },
    ],
    total: "700.00", paidBefore: "0.00", paidNow: "700.00", remaining: "0.00",
  },
  school: { nameBn: "ডেমো উচ্চ বিদ্যালয়", nameEn: "Demo High School", eiin: "123456", phone: "01700000000", email: null, address: "জামালপুর", logo: null },
  payment: {
    id: 1, receiptNo: "R-2026-00001", amount: "700.00", method: "BKASH", trxId: "8N7A6B5C", paidAt: new Date("2026-11-03T05:00:00Z"), createdAt: new Date(),
    status: "VALID", voidReason: null, voidedAt: null, collectedBy: { nameBn: "হিসাবরক্ষক", nameEn: "Accountant", role: "ACCOUNTANT" }, voidedBy: null, ...over,
  },
  lines: [
    { invoiceId: 1, title: "মাসিক বেতন - সেপ্টেম্বর ২০২৬", dueDate: "2026-09-10", amount: "650.00" },
    { invoiceId: 2, title: "<script>alert(1)</script>", dueDate: "2026-10-10", amount: "50.00" },
  ],
  student: {
    id: 1, enrollmentId: 1, studentCode: "2026-0001", nameBn: "রহিম উদ্দিন", nameEn: "Rahim Uddin", session: "2026",
    class: { nameBn: "ষষ্ঠ শ্রেণি", nameEn: "Class Six" }, section: "A", group: null, roll: 1, guardian: { name: "করিম", phone: "01712345678" },
  },
});
const labels = Object.fromEntries(
  ["title", "receiptNo", "date", "student", "studentId", "classLine", "session", "guardian", "sl", "description", "amount", "total", "inWords", "method", "methodLabel", "trxId", "collectedBy", "signature", "void", "voidReason", "footer", "eiin", "phone",
    "studentCopy", "officeCopy", "paid", "verify", "printed", "payerSign", "cutHere",
    "paidBefore", "totalPaid", "remaining", "preparedBy", "preparedRole", "sealReceived", "sealDue", "lateFee", "lateWaiver"].map((k) => [k, `[${k}]`]),
) as ReceiptLabels;
const VERIFY = "http://demo.localhost:3000/r/1-abcdefghijkl";
const extras = (d: ReceiptData): ReceiptExtras => ({
  qrSvg: qrSvg(VERIFY), barcodeSvg: code128Svg(d.payment.receiptNo, { heightMm: 7, maxWidthMm: 32 })?.svg ?? null,
  studentBarcodeSvg: code128Svg("20260001", { heightMm: 7, maxWidthMm: 30 })?.svg ?? null,
  verifyUrl: VERIFY, printedAt: "১৪ নভে ২০২৬", preparedAt: "৩ নভে ২০২৬ ১০:৩০", credit: "Developed by example.com",
});
const make = (size: "a4" | "a5" | "thermal", d = data(), fontCss = "") =>
  receiptHtml({
    data: d, size, labels, bn: true, fontCss, date: "৩ নভে ২০২৬", money: (m) => `৳${m}`, words: "সাতশত টাকা মাত্র", number: String,
    extras: size === "thermal" ? undefined : extras(d),
  });
const count = (h: string, s: string) => h.split(s).length - 1;

describe("receipt HTML", () => {
  it("both sizes show the receipt number, every line, the total, the words; text from forms is escaped", () => {
    for (const size of ["a4", "a5", "thermal"] as const) {
      const h = make(size);
      for (const s of ["R-2026-00001", "রহিম উদ্দিন", "৳650.00", "৳700.00", "সাতশত টাকা মাত্র", "8N7A6B5C", "হিসাবরক্ষক"]) expect(h).toContain(s);
      expect(h).toContain("&lt;script&gt;");
      expect(h).not.toContain("<script>");
      expect(h).not.toContain("void-stamp\">");
    }
    expect(make("a4")).toContain("size: A4 portrait");
    expect(make("a5")).toContain("size: A5");
    expect(make("thermal")).toContain("width: 80mm");
  });

  it("A4 has the student's and the office's copy, a cut line, and on each: QR, barcode, paid stamp, due, check link", () => {
    const h = make("a4");
    expect(h).toContain("[studentCopy]");
    expect(h).toContain("[officeCopy]");
    expect(count(h, 'class="cut"')).toBe(1);
    expect(count(h, '<div class="seal"><svg')).toBe(2);
    expect(count(h, "<svg")).toBe(8); // per copy: QR, Student ID and receipt barcodes, the seal
    // step by step: every line (a discount negative), total, paid now, remaining; no "paid before" row when nothing was
    // a month range: "মাসিক বেতন: 1 - 10/2026 (10 × ৳65.00)" (tests format months as numbers)
    expect(count(h, "মাসিক বেতন: 1 - 10/2026 (10 × ৳65.00)")).toBe(2);
    expect(count(h, "[lateFee]: 9 - 10/2026<")).toBe(2); // different amounts: just the sum
    for (const t of ["− ৳20.00", "[total]", "[totalPaid]", "[remaining]"]) expect(count(h, t)).toBe(2);
    expect(h).not.toContain("[paidBefore]");
    // the Student ID barcode over the student's side, the receipt's on the right
    expect(count(h, '<div class="codes m">')).toBe(2);
    expect(count(h, VERIFY)).toBe(2);
    expect(count(h, "Developed by example.com")).toBe(2); // in each copy
    expect(count(h, "৩ নভে ২০২৬ ১০:৩০")).toBe(2); // when it was prepared
    expect(count(h, "[paid]</text>")).toBe(2); // nothing left on these months: PAID in the seal
    expect(h).not.toContain('void-stamp">');
  });

  it("a long A4 receipt gives each copy its own page, without the cut line", () => {
    const d = data();
    d.lines = Array.from({ length: A4_HALF_LINES + 1 }, (_, i) => ({ invoiceId: i + 1, title: `মাস ${i + 1}`, dueDate: "2026-01-10", amount: "100.00" }));
    d.statement = { ...d.statement!, items: Array.from({ length: A4_HALF_LINES + 1 }, (_, i) => ({ kind: "single" as const, type: "FEE" as const, title: `মাস ${i + 1}`, amount: "100.00" })) };
    const h = make("a4", d);
    expect(count(h, 'class="copy long"')).toBe(2);
    expect(h).not.toContain('class="cut"');
  });

  it("the seal says DUE when the months of this receipt aren't fully paid", () => {
    const d = data();
    d.statement = { ...d.statement!, paidBefore: "100.00", paidNow: "580.00", remaining: "20.00" };
    const h = make("a4", d);
    expect(count(h, "[sealDue]</text>")).toBe(2);
    expect(h).not.toContain("[paid]</text>");
    expect(h).toContain("#b91c1c");
    expect(count(h, "[paidBefore]")).toBe(2);
    expect(count(h, 'class="sub last left"')).toBe(2);
  });

  it("A5 carries the extras too; thermal stays plain", () => {
    const h = make("a5");
    expect(h).toContain(VERIFY);
    expect(h).toContain('<div class="seal"><svg');
    expect(h).toContain("[remaining]");
    expect(make("thermal")).not.toContain("<svg");
  });

  it("a void receipt carries the stamp and the reason", () => {
    const h = make("a5", data({ status: "VOID", voidReason: "ভুল শিক্ষার্থী" }));
    expect(h).toContain('<div class="void-stamp">[void]</div>');
    expect(h).toContain("ভুল শিক্ষার্থী");
    const a4 = make("a4", data({ status: "VOID", voidReason: "ভুল শিক্ষার্থী" }));
    expect(count(a4, '<div class="void-stamp">[void]</div>')).toBe(2);
    expect(a4).not.toContain('<div class="seal"><svg'); // no seal on a void receipt
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("receipt PDF (real browser)", () => {
  // several test files close their browsers at once: give it time (and end it if it hangs)
  afterAll(() => closePdfBrowser(), 30_000);

  it("A4 (two copies) is one A4 page; a long one is two pages", async () => {
    const font = await pdfFontCss();
    const page = (pdf: string) => /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)!.slice(1).map((n) => Math.round(Number(n)));
    const a4 = (await htmlToPdf(make("a4", data(), font), { credit: "Developed by test" })).toString("latin1");
    expect(a4.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(1);
    expect(page(a4)).toEqual([595, 842]);
    const d = data();
    d.lines = Array.from({ length: 12 }, (_, i) => ({ invoiceId: i + 1, title: `মাস ${i + 1}`, dueDate: "2026-01-10", amount: "100.00" }));
    d.statement = { ...d.statement!, items: Array.from({ length: 12 }, (_, i) => ({ kind: "single" as const, type: "FEE" as const, title: `মাস ${i + 1}`, amount: "100.00" })) };
    const long = (await htmlToPdf(make("a4", d, font), { credit: null })).toString("latin1");
    expect(long.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(2);
  }, 60_000);

  it("A5 is one A5 page; thermal is 80 mm wide and only as long as the receipt", async () => {
    const font = await pdfFontCss();
    const a5 = (await htmlToPdf(make("a5", data(), font))).toString("latin1");
    const page = (pdf: string) => /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)!.slice(1).map((n) => Math.round(Number(n)));
    expect(a5.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(1);
    expect(page(a5)).toEqual([420, 595]); // 148 × 210 mm in points
    const roll = (await htmlToPdf(make("thermal", data(), font), { rollWidth: "80mm" })).toString("latin1");
    const [w, h] = page(roll);
    expect(w).toBe(227); // 80 mm
    expect(h).toBeGreaterThan(200);
    expect(h).toBeLessThan(700);
    expect(roll.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(1);
  }, 60_000);
});
