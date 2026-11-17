import { describe, expect, it } from "vitest";
import { cleanRemark, REMARK_MAX } from "./remark";

describe("cleanRemark", () => {
  it("tidies spaces and empty lines, keeps line breaks and Bangla", () => {
    expect(cleanRemark("  খুব ভালো   করেছে।\r\n\r\n\r\n  ছবি আঁকায়  আগ্রহী ")).toBe("খুব ভালো করেছে।\n\nছবি আঁকায় আগ্রহী");
  });
  it("only spaces = no remark; never longer than the limit", () => {
    expect(cleanRemark("  \n \t ")).toBe("");
    expect(cleanRemark("ক".repeat(REMARK_MAX + 20))).toHaveLength(REMARK_MAX);
  });
});
