import { describe, expect, it } from "vitest";
import { cleanFileName, photoNamer, zipFileName } from "./photo-zip-rules";

describe("names in the students' photo ZIP (T2.22)", () => {
  it("roll first, the English name in capitals; else the Bangla name; else the code", () => {
    const name = photoNamer();
    expect(name({ roll: 5, nameEn: "Md. Rahim Uddin", nameBn: "মো. রহিম উদ্দিন", code: "S26-0001" }, 2)).toBe("05 - MD. RAHIM UDDIN.jpg");
    expect(name({ roll: 12, nameEn: "", nameBn: "সুমি আক্তার", code: "S26-0002" }, 2)).toBe("12 - সুমি আক্তার.jpg");
    expect(name({ roll: 3, nameEn: "", nameBn: "", code: "S26-0003" }, 3)).toBe("003 - S26-0003.jpg");
  });
  it("the same name twice: the second gets the student code (Windows ignores case)", () => {
    const name = photoNamer();
    expect(name({ roll: 1, nameEn: "Karim", nameBn: "", code: "A1" }, 1)).toBe("1 - KARIM.jpg");
    expect(name({ roll: 1, nameEn: "karim", nameBn: "", code: "B2" }, 1)).toBe("1 - KARIM - B2.jpg");
  });
  it("characters a file name can't hold are dropped; no trailing dot", () => {
    expect(cleanFileName('Rahim / "Rony": A*B?.')).toBe("Rahim Rony A B");
    expect(cleanFileName("  মোছাঃ   সুমি  ")).toBe("মোছাঃ সুমি");
  });
  it("the ZIP's own name from the filters", () => {
    expect(zipFileName(["নবম শ্রেণি", "ক", "2026"], "ছবি")).toBe("নবম শ্রেণি - ক - 2026 - ছবি.zip");
    expect(zipFileName([null, undefined, "2026"], "ছবি")).toBe("2026 - ছবি.zip");
  });
});
