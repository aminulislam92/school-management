import { describe, expect, it } from "vitest";
import { labelSheets, parseLabelRequest, perSheet } from "./label-layout";

const req = (o: Record<string, string>) => parseLabelRequest((k) => o[k] ?? null);

describe("book labels: which copies, which sheet (T16.8)", () => {
  it("a book wins; a list of accession numbers (Bangla digits too); every copy only with new=1", () => {
    expect(req({ book: "7", copies: "1-3" })).toEqual({ which: { bookId: 7 }, onlyNew: false, layout: "24", skip: 0 });
    expect(req({ copies: "১০১-১০৩, 110", new: "1", layout: "65" })).toEqual({ which: { accessions: ["101", "102", "103", "110"] }, onlyNew: true, layout: "65", skip: 0 });
    expect(req({ new: "1" })).toMatchObject({ which: { all: true }, onlyNew: true });
    expect(req({})).toBeNull();
    expect(req({ copies: "x y" })).toBeNull();
  });
  it("skip: whole numbers below a sheet; an unknown layout is the 24 sheet", () => {
    expect(req({ book: "1", skip: "5", layout: "nope" })).toMatchObject({ layout: "24", skip: 5 });
    expect(req({ book: "1", skip: "99" })).toMatchObject({ skip: 23 });
    expect(req({ book: "1", skip: "-2" })).toMatchObject({ skip: 0 });
  });
  it("sheets: the skipped places come first", () => {
    expect([perSheet("24"), perSheet("65")]).toEqual([24, 65]);
    const s = labelSheets(Array.from({ length: 30 }, (_, i) => i), "24", 2);
    expect(s.map((x) => x.length)).toEqual([24, 8]);
    expect(s[0].slice(0, 3)).toEqual([null, null, 0]);
  });
});
