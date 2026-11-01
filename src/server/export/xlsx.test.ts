import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { attachmentHeader, buildXlsx, safeSheetName } from "./xlsx";

async function read(buf: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb.worksheets[0];
}

describe("buildXlsx", () => {
  it("title, subtitle, a frozen bold header with filters, then the rows", async () => {
    const ws = await read(
      await buildXlsx({
        sheetName: "শিক্ষার্থী",
        title: "ডেমো স্কুল — শিক্ষার্থী তালিকা",
        subtitle: ["ক্লাস: ষষ্ঠ শ্রেণি", "মোট ২ জন"],
        columns: [
          { header: "Student ID", width: 12, kind: "text" },
          { header: "নাম", width: 20 },
          { header: "রোল", width: 6, kind: "number" },
          { header: "ফোন", width: 14, kind: "text" },
          { header: "জন্মতারিখ", width: 12, kind: "date" },
        ],
        rows: [
          ["2026-0001", "রহিম উদ্দিন", 1, "01711111111", new Date("2014-03-15T00:00:00Z")],
          ["2026-0002", "সুমি আক্তার", 2, "01811111111", null],
        ],
      }),
    );
    expect(ws.name).toBe("শিক্ষার্থী");
    expect(ws.getCell("A1").value).toBe("ডেমো স্কুল — শিক্ষার্থী তালিকা");
    expect(ws.getCell("A1").font.bold).toBe(true);
    expect(ws.getCell("A3").value).toBe("মোট ২ জন");
    expect(ws.getRow(5).values).toEqual([undefined, "Student ID", "নাম", "রোল", "ফোন", "জন্মতারিখ"]);
    expect(ws.getCell("A5").font.bold).toBe(true);
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 5 });
    expect(ws.autoFilter).toBe("A5:E7"); // header row to the last row, all columns
    // Codes stay text: the leading 0 of the phone survives; the birth date is a real date.
    expect(ws.getCell("D6").value).toBe("01711111111");
    expect(ws.getCell("A6").value).toBe("2026-0001");
    expect((ws.getCell("E6").value as Date).toISOString().slice(0, 10)).toBe("2014-03-15");
    expect(ws.getCell("E6").numFmt).toBe("dd-mm-yyyy");
    expect(ws.getCell("B7").value).toBe("সুমি আক্তার");
    expect(ws.getCell("E7").value).toBeNull();
  });
});

describe("safeSheetName / attachmentHeader", () => {
  it("cleans sheet names Excel would refuse", () => {
    expect(safeSheetName("ক্লাস ৬/ক: [খ]")).toBe("ক্লাস ৬ ক   খ ");
    expect(safeSheetName("x".repeat(40))).toHaveLength(31);
    expect(safeSheetName("")).toBe("Sheet1");
  });

  it("gives browsers both a plain and a UTF-8 file name", () => {
    expect(attachmentHeader("শিক্ষার্থী-2026.xlsx")).toBe(
      `attachment; filename="__________-2026.xlsx"; filename*=UTF-8''${encodeURIComponent("শিক্ষার্থী-2026.xlsx")}`,
    );
    expect(attachmentHeader('a"b.xlsx')).toContain('filename="a_b.xlsx"');
  });
});
