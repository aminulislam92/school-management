import { describe, expect, it } from "vitest";
import { askedKinds, parseSeatDocsForm, readSeatDocs, requiredNotSeen, sniffDoc } from "./admission-docs-schema";

describe("admission papers (T10.4)", () => {
  it("a class's setting, saved and read back", () => {
    expect(readSeatDocs({ BIRTH_REG: "REQUIRED", TC: "OPTIONAL", PHOTO: "REQUIRED", PREV_RESULT: "maybe" })).toEqual({ BIRTH_REG: "REQUIRED", TC: "OPTIONAL" });
    expect(readSeatDocs(null)).toEqual({});
    expect(askedKinds({ TC: "OPTIONAL", BIRTH_REG: "REQUIRED" })).toEqual(["BIRTH_REG", "TC"]);
    const f = new FormData();
    f.set("doc_5_BIRTH_REG", "REQUIRED");
    f.set("doc_5_TC", "NONE");
    f.set("doc_6_PREV_RESULT", "OPTIONAL");
    f.set("doc_9_TC", "REQUIRED"); // not one of the circular's classes
    expect(Object.fromEntries(parseSeatDocsForm(f, [5, 6]))).toEqual({ 5: { BIRTH_REG: "REQUIRED" }, 6: { PREV_RESULT: "OPTIONAL" } });
  });

  it("required papers whose original wasn't seen", () => {
    const docs = { BIRTH_REG: "REQUIRED", TC: "REQUIRED", PREV_RESULT: "OPTIONAL" } as const;
    expect(requiredNotSeen(docs, [{ kind: "BIRTH_REG", seenAt: new Date() }, { kind: "TC", seenAt: null }])).toEqual(["TC"]);
    expect(requiredNotSeen(docs, [{ kind: "BIRTH_REG", seenAt: new Date() }, { kind: "TC", seenAt: new Date() }])).toEqual([]);
  });

  it("the file's kind from its first bytes", () => {
    const b = (...x: number[]) => new Uint8Array([...x, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(sniffDoc(new TextEncoder().encode("%PDF-1.7 ..."))).toBe("pdf");
    expect(sniffDoc(b(0xff, 0xd8, 0xff, 0xe0))).toBe("image");
    expect(sniffDoc(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image");
    expect(sniffDoc(new TextEncoder().encode("<html><script>"))).toBeNull();
  });
});
