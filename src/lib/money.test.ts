import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { amountText, parseAmount } from "./money";

describe("money as text", () => {
  it("normalises what people type", () => {
    expect(["1500", "1,500", "১৫০০", "1500.5", "০.৫০", "৳ 250", "007", "0", ""].map(parseAmount)).toEqual([
      "1500.00", "1500.00", "1500.00", "1500.50", "0.50", "250.00", "7.00", "0.00", "",
    ]);
  });

  it("refuses what isn't an amount", () => {
    expect(["-5", "12.345", "abc", "1e3", "123456789", "1.2.3", "."].map(parseAmount)).toEqual([null, null, null, null, null, null, null]);
  });

  it("prints a database Decimal the same way, without float errors", () => {
    expect([amountText(new Prisma.Decimal("1500")), amountText(new Prisma.Decimal("0.1").plus("0.2")), amountText("99.9")]).toEqual(["1500.00", "0.30", "99.90"]);
  });
});
