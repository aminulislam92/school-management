import { describe, expect, it } from "vitest";
import { testimonialInput } from "./testimonial-schema";

const ok = { exam: "SSC", year: "২০২৫", board: "Dhaka", roll: "১২৩ ৪৫৬", regNo: "1912345678", session: "২০২২–২৩", group: " বিজ্ঞান ", gpa: "5", conduct: "" };

describe("testimonial form (T13.4)", () => {
  it("Bangla digits, spaces and dashes tidied; GPA with two places", () => {
    const p = testimonialInput(2026).safeParse(ok);
    expect(p.success && p.data).toEqual({ exam: "SSC", year: 2025, board: "Dhaka", roll: "123456", regNo: "1912345678", session: "2022-23", group: "বিজ্ঞান", gpa: "5.00", conduct: "" });
  });
  it("refuses: a future year, an unknown board, short numbers, a bad session, GPA over 5", () => {
    const p = testimonialInput(2026).safeParse({ ...ok, year: "2027", board: "Gazipur", roll: "12", regNo: "abc", session: "2022", gpa: "5.5" });
    expect(p.success ? [] : p.error.issues.map((i) => i.message)).toEqual(["year", "board", "roll", "regNo", "session", "gpa"]);
    expect(testimonialInput(2026).safeParse({ ...ok, gpa: "3.756" }).success).toBe(false);
    expect(testimonialInput(2026).safeParse({ ...ok, session: "2022-2023", gpa: "4.5" }).success).toBe(true);
  });
});
