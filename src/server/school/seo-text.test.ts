// npm test — search-engine text (T19.1): descriptions clipped for Google at a word.
import { describe, expect, it } from "vitest";
import { clip, DESCRIPTION_MAX, jsonLdText, NO_INDEX, robotsRules, schoolJsonLd } from "./seo-text";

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

describe("schoolJsonLd (T19.3)", () => {
  const base = { nameBn: "রহিমপুর উচ্চ বিদ্যালয়", nameEn: "Rahimpur High School", origin: "https://rahimpur.edu.bd", logo: "/api/files/schools/1/logo-ab.webp", phone: "01711000000", email: null, addressLine: "স্টেশন রোড", upazila: "সাভার", district: "ঢাকা", eiin: "108123", foundedYear: 1965, about: "১৯৬৫ সালে প্রতিষ্ঠিত।", links: ["https://facebook.com/rahimpur", null, "javascript:x"] };
  it("the school's facts on its own address; empty ones left out; only web links", () => {
    expect(schoolJsonLd(base)).toEqual({
      "@context": "https://schema.org", "@type": "School", "@id": "https://rahimpur.edu.bd/#school",
      name: "রহিমপুর উচ্চ বিদ্যালয়", alternateName: "Rahimpur High School", url: "https://rahimpur.edu.bd/",
      logo: "https://rahimpur.edu.bd/api/files/schools/1/logo-ab.webp", image: "https://rahimpur.edu.bd/api/og-image",
      description: "১৯৬৫ সালে প্রতিষ্ঠিত।", telephone: "01711000000",
      address: { "@type": "PostalAddress", streetAddress: "স্টেশন রোড", addressLocality: "সাভার", addressRegion: "ঢাকা", addressCountry: "BD" },
      foundingDate: "1965", identifier: { "@type": "PropertyValue", propertyID: "EIIN", value: "108123" },
      sameAs: ["https://facebook.com/rahimpur"],
    });
  });
  it("little known: name, address, pictures only", () => {
    const r = schoolJsonLd({ ...base, nameEn: base.nameBn, logo: null, phone: null, addressLine: null, upazila: null, district: null, eiin: null, foundedYear: null, about: null, links: [] });
    expect(Object.keys(r).sort()).toEqual(["@context", "@id", "@type", "image", "name", "url"]);
  });
  it("a school's text can't close the script tag", () => {
    expect(jsonLdText({ name: "</script><script>alert(1)</script>" })).not.toContain("<");
    expect(JSON.parse(jsonLdText({ name: "a<b" }))).toEqual({ name: "a<b" });
  });
});
