// T2.22: names inside the students' photo ZIP — no database, tested on its own.
// "05 - MD RAHIM UDDIN.jpg": the roll first (sorted like the class register), then the English name
// (what the board's form uses), else the Bangla one; a second student of the same name gets the
// student code too. Characters Windows won't take in a file name are dropped.

export const PHOTO_SIZES = ["board", "asIs"] as const;
export type PhotoSize = (typeof PHOTO_SIZES)[number];
/** At most this many photos in one ZIP: a whole school is narrowed to a class first. */
export const PHOTO_ZIP_LIMIT = 2000;
/** The board's size: square 300 px, under 100 KB. */
export const BOARD_PHOTO = { side: 300, maxBytes: 100 * 1024 };

/** Safe in a file name on Windows, macOS and phones; Bangla stays. */
export function cleanFileName(s: string): string {
  return s
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, 80);
}

export type PhotoNamer = (s: { roll: number; nameEn: string; nameBn: string; code: string }, width: number) => string;

/** A namer for one ZIP: remembers the names used so far (case-insensitive, as Windows compares). */
export function photoNamer(): PhotoNamer {
  const used = new Set<string>();
  return (s, width) => {
    const roll = String(s.roll).padStart(width, "0");
    const name = cleanFileName(s.nameEn.toUpperCase()) || cleanFileName(s.nameBn) || s.code;
    let file = `${roll} - ${name}`;
    if (used.has(file.toLowerCase())) file = `${file} - ${s.code}`;
    used.add(file.toLowerCase());
    return `${file}.jpg`;
  };
}

/** "নবম শ্রেণি - ক - 2026 - ছবি.zip"; without a class: "শিক্ষার্থী - 2026 - ছবি.zip". */
export function zipFileName(parts: (string | null | undefined)[], word: string): string {
  return `${parts.filter((p): p is string => !!p && !!cleanFileName(p)).map(cleanFileName).concat(word).join(" - ")}.zip`;
}
