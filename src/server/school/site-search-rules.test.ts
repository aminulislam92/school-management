// npm test — the website search's rules: the words, the digit twins, the bold bits, the short piece, the pages.
import { describe, expect, it } from "vitest";
import { highlight, matchPages, searchTerms, snippet, termVariants } from "./site-search-rules";

describe("site search rules", () => {
  it("splits the words, drops LIKE's signs, refuses too short or too long", () => {
    expect(searchTerms("  ভর্তি   ২০২৭ ")).toEqual(["ভর্তি", "২০২৭"]);
    expect(searchTerms("50% off")).toEqual(["50", "off"]);
    expect(searchTerms("a")).toBeNull();
    expect(searchTerms("%_")).toBeNull();
    expect(searchTerms("x".repeat(61))).toBeNull();
  });

  it("the same number in Bangla and English digits", () => {
    expect(termVariants("২০২৬")).toEqual(["২০২৬", "2026"]);
    expect(termVariants("lab")).toEqual(["lab"]);
  });

  it("marks the words, whatever the digits or the case", () => {
    expect(highlight("ভর্তি পরীক্ষা 2026", ["২০২৬", "ভর্তি"])).toEqual([
      { text: "ভর্তি", hit: true }, { text: " পরীক্ষা ", hit: false }, { text: "2026", hit: true },
    ]);
    expect(highlight("Science Lab", ["lab"]).at(-1)).toEqual({ text: "Lab", hit: true });
  });

  it("a short piece of a long text, around the first match", () => {
    const long = "শুরু ".repeat(60) + "বার্ষিক ক্রীড়া প্রতিযোগিতা " + "শেষ ".repeat(60);
    const s = snippet(long, ["ক্রীড়া"], 80);
    expect(s).toContain("ক্রীড়া");
    expect(s.startsWith("… ") && s.endsWith(" …")).toBe(true);
    expect(snippet("ছোট লেখা", ["লেখা"])).toBe("ছোট লেখা");
  });

  it("the site's pages by name, only those the site has", () => {
    expect(matchPages(["যোগাযোগ"], () => true)).toEqual(["contact"]);
    expect(matchPages(["result"], () => true)).toEqual(["results"]);
    expect(matchPages(["ভর্তি"], (k) => k !== "admission")).toEqual([]);
  });
});
