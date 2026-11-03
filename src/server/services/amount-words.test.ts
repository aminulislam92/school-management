import { describe, expect, it } from "vitest";
import { amountInWords, numberWords } from "./amount-words";

describe("numbers in words", () => {
  it("Bangla: the 1–99 words, hundreds, thousand, lakh, crore", () => {
    expect([1, 11, 21, 29, 45, 72, 88, 99].map((n) => numberWords(n, "bn"))).toEqual(["এক", "এগারো", "একুশ", "ঊনত্রিশ", "পঁয়তাল্লিশ", "বাহাত্তর", "অষ্টাশি", "নিরানব্বই"]);
    expect(numberWords(700, "bn")).toBe("সাতশত");
    expect(numberWords(1050, "bn")).toBe("এক হাজার পঞ্চাশ");
    expect(numberWords(12550, "bn")).toBe("বারো হাজার পাঁচশত পঞ্চাশ");
    expect(numberWords(250000, "bn")).toBe("দুই লক্ষ পঞ্চাশ হাজার");
    expect(numberWords(1_05_00_101, "bn")).toBe("এক কোটি পাঁচ লক্ষ একশত এক");
    expect(numberWords(0, "bn")).toBe("");
  });

  it("English, lakh style as written in Bangladesh", () => {
    expect(numberWords(12550, "en")).toBe("twelve thousand five hundred fifty");
    expect(numberWords(1_25_000, "en")).toBe("one lakh twenty-five thousand");
    expect(numberWords(3_00_00_000, "en")).toBe("three crore");
  });

  it("refuses what isn't a whole number", () => {
    expect(() => numberWords(1.5, "bn")).toThrow(RangeError);
    expect(() => numberWords(-1, "en")).toThrow(RangeError);
  });
});

describe("amount in words (receipts)", () => {
  it("taka, paisa, 'only'", () => {
    expect(amountInWords("700.00", "bn")).toBe("সাতশত টাকা মাত্র");
    expect(amountInWords("1250.50", "bn")).toBe("এক হাজার দুইশত পঞ্চাশ টাকা পঞ্চাশ পয়সা মাত্র");
    expect(amountInWords("0.25", "bn")).toBe("শূন্য টাকা পঁচিশ পয়সা মাত্র");
    expect(amountInWords("700.00", "en")).toBe("Seven hundred taka only");
    expect(amountInWords("1250.05", "en")).toBe("One thousand two hundred fifty taka and five paisa only");
  });
});
