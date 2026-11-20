// The papers of an admission application (T10.4). No database here: the forms import it too.
//   kinds     birth registration, the last class's result / mark sheet, transfer certificate,
//             proof for a quota (T10.5)
//   per class not asked / optional / required (AdmissionSeat.docs, as { KIND: "OPTIONAL" | "REQUIRED" })
//   files     a photo or scan (JPEG, PNG, WebP: made smaller on the server) or a PDF, up to 5 MB
// "Required" is checked by the office: the original must be ticked as seen before the child is
// admitted as a student. The parent is asked to upload it, but can bring it on the day.
export const DOC_KINDS = ["BIRTH_REG", "PREV_RESULT", "TC", "QUOTA_PROOF"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export type DocNeed = "OPTIONAL" | "REQUIRED";
export type SeatDocs = Partial<Record<DocKind, DocNeed>>;

export const DOC_MAX_BYTES = 5 * 1024 * 1024;

/** A seat's saved setting, read back (anything unknown dropped). */
export function readSeatDocs(stored: unknown): SeatDocs {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
  const out: SeatDocs = {};
  for (const k of DOC_KINDS) {
    const v = (stored as Record<string, unknown>)[k];
    if (v === "OPTIONAL" || v === "REQUIRED") out[k] = v;
  }
  return out;
}

/** What one application must give: the class's papers, and a quota's proof (required) when it claims one (T10.5). */
export function docsFor(seat: SeatDocs, a: { quota: string | null; quotaRefused?: boolean }): SeatDocs {
  return a.quota && !a.quotaRefused ? { ...seat, QUOTA_PROOF: "REQUIRED" } : seat;
}

/** The kinds a class asks for, in a fixed order. */
export const askedKinds = (docs: SeatDocs): DocKind[] => DOC_KINDS.filter((k) => docs[k]);

/** The circular page's form: fields `doc_<seatId>_<KIND>` = NONE | OPTIONAL | REQUIRED. */
export function parseSeatDocsForm(f: FormData, seatIds: readonly number[]): Map<number, SeatDocs> {
  const out = new Map<number, SeatDocs>();
  for (const id of seatIds) {
    const docs: SeatDocs = {};
    for (const k of DOC_KINDS) {
      const v = String(f.get(`doc_${id}_${k}`) ?? "");
      if (v === "OPTIONAL" || v === "REQUIRED") docs[k] = v;
    }
    out.set(id, docs);
  }
  return out;
}

/** The required papers whose original the office hasn't ticked yet. */
export function requiredNotSeen(docs: SeatDocs, rows: readonly { kind: string; seenAt: Date | null }[]): DocKind[] {
  return DOC_KINDS.filter((k) => docs[k] === "REQUIRED" && !rows.some((r) => r.kind === k && r.seenAt));
}

/** What an uploaded file is, from its first bytes (never the name or the browser's word). */
export function sniffDoc(b: Uint8Array): "pdf" | "image" | null {
  if (b.length > 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "pdf";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image"; // JPEG
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image"; // PNG
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image"; // WebP
  return null;
}
