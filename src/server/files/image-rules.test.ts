import { describe, expect, it } from "vitest";
import { isPictureKey, mayPick, mayReplace, mayShrink, rekey, shrinkPlan, tooSmall, worthIt } from "./image-rules";
import { isStaffPhotoTarget, staffRank } from "./image-rules";

describe("picking an earlier picture", () => {
  it("a website place takes only the website's own pictures; private ones never", () => {
    expect(mayPick("galleryPhoto", "siteSlide")).toBe(true);
    expect(mayPick("siteSlide", "siteFacility")).toBe(true);
    expect(mayPick("siteHead", "siteMember")).toBe(true);
    for (const priv of ["studentPhoto", "staffPhoto", "applicantPhoto", "admissionDocument", "expenseVoucher", "staffDocument", "homeworkFile", "signature"])
      expect(mayPick(priv, "siteSlide")).toBe(false);
    expect(mayPick("galleryThumb", "siteSlide")).toBe(false); // too small
    expect(mayPick("galleryPhoto", "studentPhoto")).toBe(false); // not a place that picks
  });

  it("warns when the picture is too small for its new place", () => {
    expect(tooSmall({ width: 800, height: 600 }, "slide")).toBe(true); // a slide is 2000×800
    expect(tooSmall({ width: 1600, height: 900 }, "slide")).toBe(false);
    expect(tooSmall({ width: 600, height: 450 }, "photo")).toBe(false); // a photo is 300×400
    expect(tooSmall({ width: 500, height: 400 }, "gallery")).toBe(true); // 1600 long side
  });
});

describe("replacing and shrinking", () => {
  it("only pictures with a known size are replaced; a thumbnail and a paper are not", () => {
    expect(mayReplace("siteSlide")).toBe(true);
    expect(mayReplace("studentPhoto")).toBe(true);
    expect(mayReplace("galleryThumb")).toBe(false);
    expect(mayReplace("noticePdf")).toBe(false);
    expect(mayReplace("admissionDocument")).toBe(false);
  });

  it("a PDF and a thumbnail are never shrunk", () => {
    expect(isPictureKey("schools/1/x.webp")).toBe(true);
    expect(mayShrink("noticePdf", "schools/1/notices/3-ab.pdf")).toBe(false);
    expect(mayShrink("galleryThumb", "schools/1/site-thumb-ab.webp")).toBe(false);
    expect(mayShrink("admissionDocument", "schools/1/applications/docs/3-ab.jpg")).toBe(true);
  });

  it("a changed file gets a new name in the same folder, with the same beginning", () => {
    expect(rekey("schools/3/site-slide-ab12cd34.webp", "ffee00")).toBe("schools/3/site-slide-ffee00.webp");
    expect(rekey("schools/3/students/7-ab12cd.jpg", "ffee00")).toBe("schools/3/students/7-ffee00.webp");
    expect(rekey("schools/3/logo-12ab34cd.webp", "ffee00")).toBe("schools/3/logo-ffee00.webp");
    expect(rekey("schools/3/old.png", "ffee00")).toBe("schools/3/old-ffee00.webp");
  });

  it("levels: light and medium are fixed; your own needs a sensible side or size", () => {
    expect(shrinkPlan("light")).toEqual({ maxSide: 1280, quality: 72, capBytes: null });
    expect(shrinkPlan("custom", { maxKb: 300 })).toEqual({ maxSide: 4000, quality: 82, capBytes: 300 * 1024 });
    expect(shrinkPlan("custom", { maxSide: 1000 })).toEqual({ maxSide: 1000, quality: 82, capBytes: null });
    expect(shrinkPlan("custom", {})).toBeNull();
    expect(shrinkPlan("custom", { maxSide: 50 })).toBeNull();
    expect(shrinkPlan("custom", { maxKb: 1 })).toBeNull();
  });

  it("kept only when at least 5% smaller", () => {
    expect(worthIt(1000, 940)).toBe(true);
    expect(worthIt(1000, 960)).toBe(false);
  });
});

describe("a teacher's profile photo for the website (T18.11)", () => {
  it("only the head's, the president's and a committee member's places", () => {
    expect(["siteHead", "siteChair", "siteMember", "siteSlide", "sitePhoto", "logo"].filter(isStaffPhotoTarget)).toEqual(["siteHead", "siteChair", "siteMember"]);
  });
  it("the head first, then titles that name the head, then teachers, then other staff", () => {
    expect(staffRank("প্রধান শিক্ষক", "TEACHER")).toBe(0);
    expect(staffRank(" ভারপ্রাপ্ত  প্রধান শিক্ষক ", "TEACHER")).toBe(0);
    expect(staffRank("অধ্যক্ষ", "TEACHER")).toBe(0);
    expect(staffRank("Head Teacher", "TEACHER")).toBe(0);
    expect(staffRank("সহকারী প্রধান শিক্ষক", "TEACHER")).toBe(1);
    expect(staffRank("উপাধ্যক্ষ", "TEACHER")).toBe(1);
    expect(staffRank("সহকারী শিক্ষক", "TEACHER")).toBe(2);
    expect(staffRank("অফিস সহকারী", "STAFF")).toBe(3);
  });
});
