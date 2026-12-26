import { describe, expect, it } from "vitest";
import { fileOf } from "./file-kinds";

describe("what a stored file is, from its key (T18.1)", () => {
  it("each uploader's place", () => {
    const k = (rest: string) => fileOf(`schools/12/${rest}`)?.kind;
    expect([
      k("logo-ab.webp"), k("signature-ab.webp"), k("students/7-ab.webp"), k("staff/3-ab.webp"), k("staff/docs/ab.pdf"),
      k("notices/4-ab.pdf"), k("homework/9-ab.pdf"), k("applications/ab.webp"), k("applications/docs/ab.pdf"),
      k("site-slide-ab.webp"), k("site-banner-ab.jpg"), k("site-head-ab.webp"), k("site-chair-ab.webp"), k("site-member-ab.webp"),
      k("site-gallery-ab.webp"), k("site-thumb-ab.webp"), k("site-facility-ab.webp"), k("site-popup-ab.webp"), k("site-video-ab.webp"), k("expenses/4-ab.pdf"), k("something.bin"),
    ]).toEqual([
      "logo", "signature", "studentPhoto", "staffPhoto", "staffDocument", "noticePdf", "homeworkFile", "applicantPhoto", "admissionDocument",
      "siteSlide", "siteSlide", "siteHead", "siteChair", "siteMember", "galleryPhoto", "galleryThumb", "siteFacility", "sitePopup", "siteVideo", "expenseVoucher", "other",
    ]);
  });
  it("the school from the key; not a school's file → null", () => {
    expect(fileOf("schools/345/logo-a.png")).toEqual({ schoolId: 345, kind: "logo" });
    expect(fileOf("platform/x.png")).toBeNull();
  });
});
