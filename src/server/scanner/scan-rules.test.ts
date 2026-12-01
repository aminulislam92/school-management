import { describe, expect, it } from "vitest";
import { cleanCode, phoneName, readScan, receiptBarcodeText, scanHref, type ScanMessage } from "./scan-rules";

describe("mobile scanner rules", () => {
  it("cleans a scanned text", () => {
    expect(cleanCode("  2026-0001\r\n")).toBe("2026-0001");
    expect(cleanCode("a\u0000b")).toBe("a b");
    expect(cleanCode("")).toBeNull();
    expect(cleanCode("x".repeat(201))).toBeNull();
    expect(cleanCode(42)).toBeNull();
  });

  it("names a phone by its browser, or as given", () => {
    expect(phoneName("Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36")).toBe("Android · Chrome");
    expect(phoneName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1")).toBe("iPhone · Safari");
    expect(phoneName(null, "  Counter 2 ")).toBe("Counter 2");
  });

  it("reads the ID card's barcode (student code) and QR (profile address)", () => {
    expect(readScan("2026-1")).toEqual({ kind: "studentCode", code: "2026-0001" });
    expect(readScan("20260903")).toEqual({ kind: "studentCode", code: "2026-0903" }); // the barcode: no dash
    expect(readScan("https://demo.example.com/admin/students/123")).toEqual({ kind: "studentId", id: 123 });
    expect(readScan("http://demo.localhost:3000/admin/students/7/")).toEqual({ kind: "studentId", id: 7 });
    expect(readScan("8901234567890")).toEqual({ kind: "text", text: "8901234567890" });
    expect(readScan("https://evil.test/admin/students/1/edit")).toEqual({ kind: "text", text: "https://evil.test/admin/students/1/edit" });
  });

  it("reads a receipt's barcode (9 + year + number), its typed number and its QR (the check page)", () => {
    expect(receiptBarcodeText("R-2026-00012")).toBe("9202600012");
    expect(receiptBarcodeText("R-2026-123456")).toBe("92026123456");
    expect(readScan("9202600012")).toEqual({ kind: "receiptNo", receiptNo: "R-2026-00012" });
    expect(readScan("92026123456")).toEqual({ kind: "receiptNo", receiptNo: "R-2026-123456" });
    expect(readScan("r-2026-12")).toEqual({ kind: "receiptNo", receiptNo: "R-2026-00012" });
    expect(readScan("http://demo.localhost:3000/r/2096-jyJ9MA36x6QV")).toEqual({ kind: "receiptCheck", code: "2096-jyJ9MA36x6QV" });
    expect(readScan("20260012")).toEqual({ kind: "studentCode", code: "2026-0012" }); // still a student card, not a receipt
  });

  it("a receipt opens itself for those who take fees", () => {
    const r: ScanMessage = { id: 2, code: "9202600012", phone: "p", at: "", student: null, receipt: { id: 44, receiptNo: "R-2026-00012", name: "রহিম" } };
    expect(scanHref("/admin/students", r, { fees: true })).toBe("/admin/fees/payments/44");
    expect(scanHref("/admin/students", r, { fees: false })).toBeNull();
  });

  it("where the computer goes: dues on the fee page, else the profile; nowhere when unknown", () => {
    const s: ScanMessage = { id: 1, code: "2026-0001", phone: "p", at: "", student: { id: 9, code: "2026-0001", name: "রহিম" } };
    expect(scanHref("/admin/fees/collect", s, { fees: true })).toBe("/admin/fees/collect?q=2026-0001");
    expect(scanHref("/admin/fees/collect", s, { fees: false })).toBe("/admin/students/9");
    expect(scanHref("/admin/attendance", s, { fees: true })).toBe("/admin/students/9");
    expect(scanHref("/admin", { ...s, student: null }, { fees: true })).toBeNull();
  });

  it("in the library every scan belongs at the lending desk (T16.5)", () => {
    const card: ScanMessage = { id: 2, code: "LIB-2026-0001", phone: "p", at: "", student: null };
    expect(scanHref("/admin/library/books", card, { fees: false })).toBe("/admin/library/desk");
    expect(scanHref("/admin/library", { ...card, student: { id: 9, code: "2026-0001", name: "রহিম" } }, { fees: false })).toBe("/admin/library/desk");
    expect(scanHref("/admin/libraryx", card, { fees: false })).toBeNull();
  });
});
