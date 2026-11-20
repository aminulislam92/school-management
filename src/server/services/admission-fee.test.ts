import { describe, expect, it } from "vitest";
import { admissionFeeLines, readFeeLines } from "./admission-fee";

const t = (nameEn: string, frequency = "ONE_TIME", isActive = true) => ({ nameBn: nameEn, nameEn, frequency, isActive });
const rows = [
  { feeTypeId: 1, groupId: null, amount: "2000.00", feeType: t("Admission Fee") },
  { feeTypeId: 2, groupId: null, amount: "1500", feeType: t("Session Fee") },
  { feeTypeId: 2, groupId: 7, amount: "1800.50", feeType: t("Session Fee") }, // science: its own
  { feeTypeId: 3, groupId: null, amount: "500", feeType: t("Monthly Tuition", "MONTHLY") },
  { feeTypeId: 4, groupId: null, amount: "0", feeType: t("Library") },
  { feeTypeId: 5, groupId: null, amount: "300", feeType: t("Old", "ONE_TIME", false) },
  { feeTypeId: 6, groupId: null, amount: "900", feeType: t("Board form fill-up fee (irregular)") },
  { feeTypeId: 8, groupId: 9, amount: "700", feeType: t("Lab Fee") }, // another group only
];

describe("the admission fee (T10.3)", () => {
  it("one-time fees of the class; the group's own amount wins; nothing monthly, zero, switched off or skipped", () => {
    const r = admissionFeeLines(rows, null, ["Board form fill-up fee (irregular)"]);
    expect(r.lines.map((l) => [l.feeTypeId, l.amount])).toEqual([[1, "2000.00"], [2, "1500.00"]]);
    expect(r.total).toBe("3500.00");
    const science = admissionFeeLines(rows, 7, ["Board form fill-up fee (irregular)"]);
    expect(science.lines.map((l) => [l.feeTypeId, l.amount])).toEqual([[1, "2000.00"], [2, "1800.50"]]);
    expect(science.total).toBe("3800.50");
    expect(admissionFeeLines(rows, 9).lines.map((l) => l.feeTypeId)).toEqual([1, 2, 6, 8]);
  });

  it("nothing set up: no lines, nothing to pay", () => {
    expect(admissionFeeLines([], null)).toEqual({ lines: [], total: "0.00" });
  });

  it("the saved lines read back, or null", () => {
    const lines = admissionFeeLines(rows, null).lines;
    expect(readFeeLines(JSON.parse(JSON.stringify(lines)))).toEqual(lines);
    expect(readFeeLines([{ feeTypeId: "1" }])).toBeNull();
    expect(readFeeLines(null)).toBeNull();
  });
});
