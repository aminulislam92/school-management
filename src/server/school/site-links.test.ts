import { describe, expect, it } from "vitest";
import { creditLink, mapEmbedUrl, mapQuery, socialUrl, usefulLinks } from "./site-links";

describe("the map setting", () => {
  it("takes coordinates, a full Google Maps link or a name to search", () => {
    expect(mapQuery("")).toEqual({ ok: true, query: null });
    expect(mapQuery(" 23.2104 , 90.0512 ")).toEqual({ ok: true, query: "23.2104,90.0512" });
    expect(mapQuery("https://www.google.com/maps/@23.21,90.05,15z")).toEqual({ ok: true, query: "23.21,90.05" });
    expect(mapQuery("https://www.google.com/maps/place/Kadambari+High+School/@23.2,90.0,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d23.2104!4d90.0512")).toEqual({ ok: true, query: "23.2104,90.0512" });
    expect(mapQuery("https://maps.google.com/?q=Rajoir+Madaripur")).toEqual({ ok: true, query: "Rajoir Madaripur" });
    expect(mapQuery("কদমবাড়ী উচ্চ বিদ্যালয়, রাজৈর, মাদারীপুর")).toEqual({ ok: true, query: "কদমবাড়ী উচ্চ বিদ্যালয়, রাজৈর, মাদারীপুর" });
  });
  it("refuses a short share link (it can't be read) and other sites", () => {
    expect(mapQuery("https://maps.app.goo.gl/AbCd123")).toEqual({ ok: false, error: "mapShortLink" });
    expect(mapQuery("https://evil.example/maps/@1.1,2.2")).toEqual({ ok: false, error: "mapLink" });
    expect(mapQuery("95.1, 90.2")).toEqual({ ok: false, error: "mapLink" });
  });
  it("embeds by the search text", () => {
    expect(mapEmbedUrl("23.2,90.0")).toBe("https://maps.google.com/maps?q=23.2%2C90.0&z=15&output=embed");
  });
});

describe("social links", () => {
  it("only that site, made https, something after the domain", () => {
    expect(socialUrl("facebook", "facebook.com/kadambarihs")).toEqual({ ok: true, url: "https://facebook.com/kadambarihs" });
    expect(socialUrl("facebook", "http://m.facebook.com/kadambarihs")).toEqual({ ok: true, url: "https://m.facebook.com/kadambarihs" });
    expect(socialUrl("youtube", "https://www.youtube.com/@kadambari")).toEqual({ ok: true, url: "https://www.youtube.com/@kadambari" });
    expect(socialUrl("facebook", "https://facebook.com")).toEqual({ ok: false });
    expect(socialUrl("facebook", "https://facebook.com.evil.example/x")).toEqual({ ok: false });
    expect(socialUrl("youtube", "javascript:alert(1)")).toEqual({ ok: false });
    expect(socialUrl("youtube", "")).toEqual({ ok: true, url: null });
  });
});

describe("useful links", () => {
  it("the school's own board, and the madrasah directorate for a madrasah", () => {
    expect(usefulLinks("Dhaka").map((l) => l.key)).toEqual(["dshe", "moedu", "portal", "board", "results"]);
    expect(usefulLinks("Dhaka")[3]).toEqual({ key: "board", href: "https://dhakaeducationboard.gov.bd", board: "Dhaka" });
    expect(usefulLinks("Madrasah")[0].key).toBe("dme");
    expect(usefulLinks(null).map((l) => l.key)).toEqual(["dshe", "moedu", "portal", "results"]);
  });
});

describe("the credit line", () => {
  it("links the website it names", () => {
    expect(creditLink("Developed by diverceit.com")).toEqual({ text: "Developed by diverceit.com", href: "https://diverceit.com" });
    expect(creditLink("সফটওয়্যার: স্কুল ম্যানেজার")).toEqual({ text: "সফটওয়্যার: স্কুল ম্যানেজার", href: null });
    expect(creditLink("")).toBeNull();
  });
});
