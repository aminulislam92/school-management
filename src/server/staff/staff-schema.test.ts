// T2.18: a designation names a teacher or other staff (কর্মচারী) — whichever way য়/ড়/ঢ় was typed.
import { describe, expect, it } from "vitest";
import { categoryFor } from "./staff-schema";

describe("teacher or staff, from the designation", () => {
  it("য়, ড়, ঢ় typed as one letter or as the letter + the dot: the same answer", () => {
    for (const aya of ["আ\u09df\u09be", "আ\u09af\u09bc\u09be"]) expect(categoryFor(aya), escape(aya)).toBe("STAFF"); // আয়া
    for (const jharudar of ["\u099d\u09be\u09dc\u09c1\u09a6\u09be\u09b0", "\u099d\u09be\u09a1\u09bc\u09c1\u09a6\u09be\u09b0"]) expect(categoryFor(jharudar)).toBe("STAFF"); // ঝাড়ুদার
  });
  it("office work is staff, teaching is a teacher", () => {
    expect(categoryFor("অফিস সহকারী")).toBe("STAFF");
    expect(categoryFor("Night Guard")).toBe("STAFF");
    expect(categoryFor("সহকারী শিক্ষক")).toBe("TEACHER");
    expect(categoryFor("প্রধান শিক্ষক")).toBe("TEACHER");
  });
});
