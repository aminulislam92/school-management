// T18.7–T18.9: the rules for reusing, replacing and shrinking a school's pictures, with no database
// (so the routes, the actions and the tests share them).
//   - pick:    which earlier pictures may be put in a place ("from the library"). A website place
//              takes only the website's own pictures (public anyway); a student's or staff photo,
//              an admission paper or a voucher is private and never offered. The picked picture is
//              copied and cut again for its new place (a slide 5:2, a facility 4:3 …).
//   - replace: a new picture for a file, in every place it is used, each at that place's size.
//   - shrink:  a smaller copy (fewer pixels, lower quality); a logo or signature stays lossless.
// Every change writes a NEW file under a new name (rekey), so browsers never show the old picture,
// and the old file goes to the trash (30 days), so nothing is lost by a mistake.
import type { FileKind } from "./file-kinds";
import { IMAGE_SIZES, type ImageKind } from "@/server/storage/images";

/** The upload kinds (src/app/api/files/upload) that may take an earlier picture, and the size each cuts to. */
export const PICK_TARGETS = {
  siteSlide: "slide",
  sitePhoto: "gallery",
  siteFacility: "facility",
  sitePopup: "popup",
  siteHead: "photo",
  siteChair: "photo",
  siteMember: "photo",
  siteVideo: "cover", // T26.4: a gallery video's cover
} as const satisfies Record<string, ImageKind>;
export type PickTarget = keyof typeof PICK_TARGETS;

/** The pictures that may be picked: the website's own (whole ones — a gallery thumbnail is too small). */
export const PICK_SOURCES: readonly FileKind[] = ["siteSlide", "siteHead", "siteChair", "siteMember", "galleryPhoto", "siteFacility", "sitePopup", "siteVideo"];

export const isPickTarget = (kind: string): kind is PickTarget => Object.hasOwn(PICK_TARGETS, kind);
export const mayPick = (source: string, target: string) => isPickTarget(target) && (PICK_SOURCES as readonly string[]).includes(source);

/**
 * Would this picture look blurred in that place? Cut-to-fill places (slide, photo, facility) need
 * both sides at least 60% of the frame; fit-inside places (gallery, pop-up) the longer side 50%.
 */
export function tooSmall(size: { width: number; height: number }, target: ImageKind): boolean {
  const s = IMAGE_SIZES[target];
  if ("crop" in s && s.crop) return size.width < s.width * 0.6 || size.height < s.height * 0.6;
  return Math.max(size.width, size.height) < Math.max(s.width, s.height) * 0.5;
}

/** The size a file's kind is cut to when it is replaced; null = not replaceable here (PDFs, papers, thumbnails). */
export const REPLACE_SIZE: Partial<Record<FileKind, ImageKind>> = {
  logo: "logo",
  signature: "signature",
  studentPhoto: "photo",
  staffPhoto: "photo",
  applicantPhoto: "photo",
  siteHead: "photo",
  siteChair: "photo",
  siteMember: "photo",
  siteSlide: "slide",
  galleryPhoto: "gallery",
  siteFacility: "facility",
  sitePopup: "popup",
  siteVideo: "cover",
};
export const mayReplace = (kind: string) => Object.hasOwn(REPLACE_SIZE, kind);

/** Pictures only (a PDF is not shrunk); the key's ending says what it is. */
export const isPictureKey = (key: string) => /\.(webp|jpe?g|png)$/i.test(key);
/** A logo or a signature keeps every line: shrinking makes it smaller, never blurrier. */
export const isLosslessKind = (kind: string) => kind === "logo" || kind === "signature";
/** A gallery thumbnail is made from its photo; it changes with the photo, never on its own. */
export const mayShrink = (kind: string, key: string) => kind !== "galleryThumb" && isPictureKey(key);

/**
 * A new name for a changed file, in the same folder and with the same beginning (so its kind and
 * public / private stay): "schools/3/site-slide-ab12cd.webp" → "schools/3/site-slide-<hex>.webp";
 * a name without a "-<hex>" ending gets one.
 */
export function rekey(key: string, hex: string): string {
  const slash = key.lastIndexOf("/");
  const dir = key.slice(0, slash + 1);
  const base = key.slice(slash + 1).replace(/\.[^.]+$/, "");
  const stem = /-[0-9a-f]{6,}$/i.test(base) ? base.replace(/-[0-9a-f]{6,}$/i, "") : base;
  return `${dir}${stem}-${hex}.webp`;
}

// ── shrinking ──
export const SHRINK_LEVELS = ["light", "medium", "custom"] as const;
export type ShrinkLevel = (typeof SHRINK_LEVELS)[number];
export type ShrinkPlan = { maxSide: number; quality: number; capBytes: number | null };

/** Bounds for "your own size": a side from 200 to 4000 px, a size from 20 KB to 5 MB. */
export const SHRINK_SIDE = { min: 200, max: 4000 } as const;
export const SHRINK_KB = { min: 20, max: 5 * 1024 } as const;

/** What a level means: light = small enough for the web, medium = more detail; custom = the person's numbers. */
export function shrinkPlan(level: ShrinkLevel, custom: { maxSide?: number | null; maxKb?: number | null } = {}): ShrinkPlan | null {
  if (level === "light") return { maxSide: 1280, quality: 72, capBytes: null };
  if (level === "medium") return { maxSide: 1920, quality: 80, capBytes: null };
  const side = custom.maxSide ?? null;
  const kb = custom.maxKb ?? null;
  if (side === null && kb === null) return null;
  if (side !== null && (!Number.isInteger(side) || side < SHRINK_SIDE.min || side > SHRINK_SIDE.max)) return null;
  if (kb !== null && (!Number.isInteger(kb) || kb < SHRINK_KB.min || kb > SHRINK_KB.max)) return null;
  return { maxSide: side ?? SHRINK_SIDE.max, quality: 82, capBytes: kb === null ? null : kb * 1024 };
}

/** Worth keeping? Only when the new file is at least 5% smaller — otherwise the old one stays. */
export const worthIt = (before: number, after: number) => after < before * 0.95;

// ── T18.11: a teacher's profile photo for a website place ──

/**
 * The website places that may take a staff member's profile photo: the head's and the president's
 * photos, a committee member's. Profile photos are private; the admin picks one on purpose and the
 * website gets a public copy (the profile keeps its own, still private).
 */
export const STAFF_PHOTO_TARGETS = ["siteHead", "siteChair", "siteMember"] as const;
export type StaffPhotoTarget = (typeof STAFF_PHOTO_TARGETS)[number];
export const isStaffPhotoTarget = (k: string): k is StaffPhotoTarget => (STAFF_PHOTO_TARGETS as readonly string[]).includes(k);

const HEAD_TITLES = ["প্রধান শিক্ষক", "ভারপ্রাপ্ত প্রধান শিক্ষক", "অধ্যক্ষ", "ভারপ্রাপ্ত অধ্যক্ষ", "সুপার", "সুপারিনটেনডেন্ট", "head teacher", "headmaster", "headmistress", "principal", "acting head teacher", "acting principal"];
const NEAR_HEAD = /প্রধান|অধ্যক্ষ|াধ্যক্ষ|সুপার|head|principal/i; // "াধ্যক্ষ": উপাধ্যক্ষ (the vowel joins)

/**
 * Who comes first in the list: the head (প্রধান শিক্ষক, অধ্যক্ষ, সুপার — also "ভারপ্রাপ্ত"), then
 * titles that name the head (সহকারী প্রধান শিক্ষক, উপাধ্যক্ষ …), then teachers, then other staff.
 */
export function staffRank(designation: string, category: string): number {
  const d = designation.trim().replace(/\s+/g, " ").toLowerCase();
  if (HEAD_TITLES.includes(d)) return 0;
  if (NEAR_HEAD.test(d)) return 1;
  return category === "TEACHER" ? 2 : 3;
}
