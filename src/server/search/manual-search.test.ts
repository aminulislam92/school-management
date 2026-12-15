// npm test — the panel search finds manual chapters (T24.8) by their title or a heading.
import { describe, expect, it } from "vitest";
import { chapterMatches } from "./panel-search-rules";

describe("manual chapters in the panel search", () => {
  const c = { title: "ফি আদায় করা", headings: ["টাকা কোথায় বসে", "সমস্যা হলে"] };
  it("every word in the title or one heading", () => {
    expect(chapterMatches(c, ["ফি"])).toBe(true);
    expect(chapterMatches(c, ["টাকা", "বসে"])).toBe(true);
    expect(chapterMatches(c, ["হাজিরা"])).toBe(false);
  });
});
