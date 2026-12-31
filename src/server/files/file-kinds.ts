// What a stored file is, from its key (T18.1) — no database, so the storage, the register and the
// tests share it. Keys are "schools/<id>/<where>…" (see each uploader); anything else is "other".
export const FILE_KINDS = [
  "logo", "signature", "studentPhoto", "staffPhoto", "staffDocument", "noticePdf", "homeworkFile",
  "applicantPhoto", "admissionDocument", "entryPhoto", "siteSlide", "siteHead", "siteChair", "siteMember",
  "galleryPhoto", "galleryThumb", "siteFacility", "sitePopup", "siteVideo", "expenseVoucher", "other",
] as const;
export type FileKind = (typeof FILE_KINDS)[number];

const RULES: [RegExp, FileKind][] = [
  [/^logo-/, "logo"],
  [/^signature-/, "signature"],
  [/^students\//, "studentPhoto"],
  [/^staff\/docs\//, "staffDocument"],
  [/^staff\//, "staffPhoto"],
  [/^notices\//, "noticePdf"],
  [/^homework\//, "homeworkFile"],
  [/^applications\/docs\//, "admissionDocument"],
  [/^applications\//, "applicantPhoto"],
  [/^entries\//, "entryPhoto"], // T28
  [/^site-(?:slide|banner)-/, "siteSlide"],
  [/^site-head-/, "siteHead"],
  [/^site-chair-/, "siteChair"],
  [/^site-member-/, "siteMember"],
  [/^site-gallery-/, "galleryPhoto"],
  [/^site-thumb-/, "galleryThumb"],
  [/^site-facility-/, "siteFacility"],
  [/^site-popup-/, "sitePopup"],
  [/^site-video-/, "siteVideo"], // T26.4: a gallery video's cover picture
  [/^expenses\//, "expenseVoucher"],
];

/** "schools/12/students/7-ab.webp" → { schoolId: 12, kind: "studentPhoto" }; not a school's file → null. */
export function fileOf(key: string): { schoolId: number; kind: FileKind } | null {
  const m = /^schools\/(\d+)\/(.+)$/.exec(key);
  if (!m) return null;
  const rest = m[2];
  return { schoolId: Number(m[1]), kind: RULES.find(([re]) => re.test(rest))?.[1] ?? "other" };
}
