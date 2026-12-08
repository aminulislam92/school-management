// npm test — search-engine text (T19.1): descriptions clipped for Google at a word.
import { describe, expect, it } from "vitest";
import { clip, DESCRIPTION_MAX, NO_INDEX, robotsRules } from "./seo-text";

describe("clip", () => {
  it("empty or spaces → null; short text one line, unchanged", () => {
    expect([clip(null), clip(""), clip("  \n ")]).toEqual([null, null, null]);
    expect(clip("  ভর্তি\nচলছে  ")).toBe("ভর্তি চলছে");
  });
  it("long text: at most 160 characters, cut at a word, with …", () => {
    const long = "বার্ষিক ক্রীড়া প্রতিযোগিতা ".repeat(20);
    const c = clip(long)!;
    expect([...c].length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(c.endsWith("…")).toBe(true);
    expect(long.startsWith(c.slice(0, -1))).toBe(true);
    expect(c.slice(0, -1).endsWith(" ")).toBe(false);
  });
  it("one very long word is cut where it must", () => {
    expect([...clip("x".repeat(400))!].length).toBe(DESCRIPTION_MAX);
  });
  it("private pages: not listed, links not followed", () => {
    expect(NO_INDEX.robots).toEqual({ index: false, follow: false });
  });
});

describe("robotsRules (T19.2)", () => {
  it("an open site: its pages and public pictures, never a panel, login or private link; its sitemap", () => {
    const r = robotsRules("open", "https://school.edu.bd");
    const rule = r.rules[0] as { allow: string[]; disallow: string[] };
    expect(rule.allow).toEqual(["/", "/api/files/", "/api/og-image", "/api/favicon"]);
    for (const p of ["/admin", "/portal", "/super", "/login", "/admission/a/", "/verify/", "/api/"]) expect(rule.disallow).toContain(p);
    expect(r.sitemap).toBe("https://school.edu.bd/sitemap.xml");
  });
  it("a closed school (or no address): nothing", () => {
    expect(robotsRules("closed", "https://x.test")).toEqual({ rules: [{ userAgent: "*", disallow: "/" }] });
    expect(robotsRules("open", null)).toEqual({ rules: [{ userAgent: "*", disallow: "/" }] });
  });
});
