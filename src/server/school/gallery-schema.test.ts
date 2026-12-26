import { describe, expect, it } from "vitest";
import { facebookEmbed, facebookVideo, isVertical, parsePhotoMeta, parseVideoForm, youtubeId } from "./gallery-schema";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("a YouTube link", () => {
  it("gives the video's id however it was copied", () => {
    for (const s of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
      "youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      "https://www.youtube.com/live/dQw4w9WgXcQ?feature=share",
      "dQw4w9WgXcQ",
    ]) expect(youtubeId(s), s).toBe("dQw4w9WgXcQ");
  });
  it("refuses other sites and broken links", () => {
    for (const s of ["https://vimeo.com/123", "https://evil.example/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/@school", "https://youtu.be/short", "", "not a link"]) expect(youtubeId(s), s).toBeNull();
  });
});

describe("a Facebook link (T26.1)", () => {
  it("a reel: its number, a clean link, and tall", () => {
    for (const l of ["https://www.facebook.com/reel/1234567890123456", "https://m.facebook.com/reel/1234567890123456/?mibextid=abc", "facebook.com/reel/1234567890123456", "https://web.facebook.com/reel/1234567890123456?s=yWDuG2"])
      expect(facebookVideo(l), l).toEqual({ id: "1234567890123456", url: "https://www.facebook.com/reel/1234567890123456", reel: true });
  });
  it("a page's video, a watch link, video.php", () => {
    expect(facebookVideo("https://www.facebook.com/snjhighschool/videos/987654321098765/?mibextid=xyz")).toEqual({ id: "987654321098765", url: "https://www.facebook.com/snjhighschool/videos/987654321098765/", reel: false });
    expect(facebookVideo("https://www.facebook.com/snjhighschool/videos/sports-day-2026/987654321098765")).toMatchObject({ id: "987654321098765", url: "https://www.facebook.com/snjhighschool/videos/987654321098765/" });
    expect(facebookVideo("https://www.facebook.com/watch/?v=987654321098765&ref=sharing")).toEqual({ id: "987654321098765", url: "https://www.facebook.com/watch/?v=987654321098765", reel: false });
    expect(facebookVideo("https://m.facebook.com/watch?v=987654321098765")).toMatchObject({ id: "987654321098765" });
    expect(facebookVideo("https://www.facebook.com/video.php?v=987654321098765")).toMatchObject({ id: "987654321098765" });
  });
  it("short links hide the number: ask for the full link", () => {
    for (const l of ["https://fb.watch/abcDEF123/", "https://www.facebook.com/share/v/1AbCdEfGh/", "https://www.facebook.com/share/r/1AbCdEfGh/"]) expect(facebookVideo(l), l).toBe("short");
  });
  it("refuses a page, a post, other sites and look-alikes", () => {
    for (const l of ["https://www.facebook.com/snjhighschool", "https://www.facebook.com/snjhighschool/posts/123456789", "https://www.facebook.com/reel/abc", "https://facebook.com.evil.example/reel/1234567890", "https://notfacebook.com/reel/1234567890", "https://youtube.com/watch?v=dQw4w9WgXcQ", ""])
      expect(facebookVideo(l), l).toBeNull();
  });
  it("the player link carries the clean video link", () => {
    expect(facebookEmbed({ url: "https://www.facebook.com/reel/1234567890123456" })).toBe("https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Freel%2F1234567890123456&show_text=false&autoplay=true");
  });
});

describe("the gallery forms", () => {
  it("a video needs a link and a title; the date may be empty", () => {
    const r = parseVideoForm(form({ link: "youtu.be/dQw4w9WgXcQ", title: " বার্ষিক ক্রীড়া ", takenOn: "" }));
    expect(r.success && r.data).toEqual({ link: { provider: "youtube", youtubeId: "dQw4w9WgXcQ" }, title: "বার্ষিক ক্রীড়া", takenOn: null, vertical: false });
    const bad = parseVideoForm(form({ link: "https://vimeo.com/1", title: "ক", takenOn: "2026-13-01" }));
    expect(bad.success ? [] : bad.error.issues.map((i) => `${String(i.path[0])}:${i.message}`)).toEqual(["link:link", "title:title", "takenOn:date"]);
  });
  it("a Facebook video: tall when it's a reel or ticked; a short link gets its own message", () => {
    const reel = parseVideoForm(form({ link: "https://www.facebook.com/reel/1234567890123456", title: "ক্রীড়া", takenOn: "" }));
    expect(reel.success && reel.data.link).toEqual({ provider: "facebook", fbId: "1234567890123456", fbUrl: "https://www.facebook.com/reel/1234567890123456", reel: true });
    expect(reel.success && isVertical(reel.data)).toBe(true);
    const page = parseVideoForm(form({ link: "https://www.facebook.com/school/videos/987654321098765", title: "ক্রীড়া", takenOn: "", vertical: "on" }));
    expect(page.success && isVertical(page.data)).toBe(true);
    const yt = parseVideoForm(form({ link: "youtu.be/dQw4w9WgXcQ", title: "ক্রীড়া", takenOn: "", vertical: "on" }));
    expect(yt.success && isVertical(yt.data)).toBe(false);
    const short = parseVideoForm(form({ link: "https://fb.watch/abc/", title: "ক্রীড়া", takenOn: "" }));
    expect(short.success ? [] : short.error.issues.map((i) => i.message)).toEqual(["fbShort"]);
  });
  it("a photo's caption and album are optional", () => {
    expect(parsePhotoMeta(form({ caption: "  ", album: "ক্রীড়া ২০২৬", takenOn: "2026-02-10" })).data).toEqual({ caption: null, album: "ক্রীড়া ২০২৬", takenOn: "2026-02-10" });
  });
});
