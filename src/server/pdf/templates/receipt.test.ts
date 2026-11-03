import { afterAll, describe, expect, it } from "vitest";
import type { ReceiptData } from "@/server/fees/receipts";
import { findChrome, htmlToPdf, pdfFontCss } from "../engine";
import { receiptHtml, type ReceiptLabels } from "./receipt";

const data = (over: Partial<ReceiptData["payment"]> = {}): ReceiptData => ({
  school: { nameBn: "ডেমো উচ্চ বিদ্যালয়", nameEn: "Demo High School", eiin: "123456", phone: "01700000000", email: null, address: "জামালপুর", logo: null },
  payment: {
    id: 1, receiptNo: "R-2026-00001", amount: "700.00", method: "BKASH", trxId: "8N7A6B5C", paidAt: new Date("2026-11-03T05:00:00Z"), createdAt: new Date(),
    status: "VALID", voidReason: null, voidedAt: null, collectedBy: { nameBn: "হিসাবরক্ষক", nameEn: "Accountant" }, voidedBy: null, ...over,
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
  ["title", "receiptNo", "date", "student", "studentId", "classLine", "session", "guardian", "sl", "description", "amount", "total", "inWords", "method", "methodLabel", "trxId", "collectedBy", "signature", "void", "voidReason", "footer", "eiin", "phone"].map((k) => [k, `[${k}]`]),
) as ReceiptLabels;
const make = (size: "a5" | "thermal", d = data(), fontCss = "") =>
  receiptHtml({ data: d, size, labels, bn: true, fontCss, date: "৩ নভে ২০২৬", money: (m) => `৳${m}`, words: "সাতশত টাকা মাত্র", number: String });

describe("receipt HTML", () => {
  it("both sizes show the receipt number, every line, the total, the words; text from forms is escaped", () => {
    for (const size of ["a5", "thermal"] as const) {
      const h = make(size);
      for (const s of ["R-2026-00001", "রহিম উদ্দিন", "৳650.00", "৳700.00", "সাতশত টাকা মাত্র", "8N7A6B5C", "হিসাবরক্ষক"]) expect(h).toContain(s);
      expect(h).toContain("&lt;script&gt;");
      expect(h).not.toContain("<script>");
      expect(h).not.toContain("void-stamp\">");
    }
    expect(make("a5")).toContain("size: A5");
    expect(make("thermal")).toContain("width: 80mm");
  });

  it("a void receipt carries the stamp and the reason", () => {
    const h = make("a5", data({ status: "VOID", voidReason: "ভুল শিক্ষার্থী" }));
    expect(h).toContain('<div class="void-stamp">[void]</div>');
    expect(h).toContain("ভুল শিক্ষার্থী");
  });
});

let hasChrome = true;
try {
  findChrome();
} catch {
  hasChrome = false;
}

describe.skipIf(!hasChrome)("receipt PDF (real browser)", () => {
  afterAll(async () => {
    const g = globalThis as unknown as { __pdfBrowser?: Promise<{ close(): Promise<void> }> };
    await (await g.__pdfBrowser)?.close();
  });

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
