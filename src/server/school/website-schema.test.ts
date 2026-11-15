import { describe, expect, it } from "vitest";
import { themeOf } from "@/lib/site-themes";
import { parseWebsiteForm } from "./website-schema";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("website form", () => {
  it("reads it: Bangla year digits, empty boxes become null, checkboxes", () => {
    const r = parseWebsiteForm(form({ theme: "maroon", tagline: "  ", about: "পরিচিতি", foundedYear: "১৯৭২", headName: "", headTitle: "", headMessage: "", chairName: " আব্দুল করিম ", chairTitle: "", chairMessage: "শুভেচ্ছা", mapQuery: "23.2104, 90.0512", facebookUrl: "facebook.com/kadambari", showStats: "on" }));
    expect(r.success && r.data).toEqual({ theme: "maroon", tagline: null, about: "পরিচিতি", foundedYear: 1972, headName: null, headTitle: null, headMessage: null, chairName: "আব্দুল করিম", chairTitle: null, chairMessage: "শুভেচ্ছা", officeHours: null, mapQuery: "23.2104,90.0512", facebookUrl: "https://facebook.com/kadambari", youtubeUrl: null, showTeachers: false, showStats: true });
  });
  it("refuses a bad year, an unknown colour, too long text", () => {
    const issues = (o: Record<string, string>) => { const r = parseWebsiteForm(form({ theme: "green", ...o })); return r.success ? [] : r.error.issues.map((i) => `${String(i.path[0])}:${i.message}`); };
    expect(issues({ foundedYear: "72" })).toEqual(["foundedYear:year"]);
    expect(issues({ foundedYear: "3000" })).toEqual(["foundedYear:year"]);
    expect(issues({ theme: "pink" })).toEqual(["theme:theme"]);
    expect(issues({ tagline: "ক".repeat(121) })).toEqual(["tagline:tooLong"]);
    expect(issues({ chairMessage: "ক".repeat(1501) })).toEqual(["chairMessage:tooLong"]);
    expect(issues({ mapQuery: "https://maps.app.goo.gl/x1" })).toEqual(["mapQuery:mapShortLink"]);
    expect(issues({ facebookUrl: "https://example.com/page", youtubeUrl: "youtube.com" })).toEqual(["facebookUrl:facebook", "youtubeUrl:youtube"]);
  });
  it("an unknown or missing colour falls back to green", () => {
    expect(themeOf("pink")).toEqual(themeOf("green"));
    expect(themeOf(null).main).toBe("#0B6B4B");
  });
});
