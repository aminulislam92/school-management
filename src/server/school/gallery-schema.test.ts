import { describe, expect, it } from "vitest";
import { parsePhotoMeta, parseVideoForm, youtubeId } from "./gallery-schema";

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

describe("the gallery forms", () => {
  it("a video needs a link and a title; the date may be empty", () => {
    const r = parseVideoForm(form({ link: "youtu.be/dQw4w9WgXcQ", title: " বার্ষিক ক্রীড়া ", takenOn: "" }));
    expect(r.success && r.data).toEqual({ youtubeId: "dQw4w9WgXcQ", title: "বার্ষিক ক্রীড়া", takenOn: null });
    const bad = parseVideoForm(form({ link: "https://vimeo.com/1", title: "ক", takenOn: "2026-13-01" }));
    expect(bad.success ? [] : bad.error.issues.map((i) => `${String(i.path[0])}:${i.message}`)).toEqual(["youtubeId:link", "title:title", "takenOn:date"]);
  });
  it("a photo's caption and album are optional", () => {
    expect(parsePhotoMeta(form({ caption: "  ", album: "ক্রীড়া ২০২৬", takenOn: "2026-02-10" })).data).toEqual({ caption: null, album: "ক্রীড়া ২০২৬", takenOn: "2026-02-10" });
  });
});
