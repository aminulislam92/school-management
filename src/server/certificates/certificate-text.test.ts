import { describe, expect, it } from "vitest";
import { certificateKindInput, fillText, kindInputFromValues, LetterheadInput, PREFIX_RE, TEXT_VARIANTS, textProblem } from "./certificate-text";

const P = TEXT_VARIANTS.TC[0].placeholders;

describe("certificate wording (T13.7)", () => {
  it("a sentence: long enough, whole placeholders only, this variant's only, with {name}", () => {
    expect(textProblem("এই মর্মে জানানো যাচ্ছে যে {name}, পিতা {father}, ভালো ছাত্র।", P)).toBeNull();
    expect(textProblem("{name} ভালো", P)).toEqual({ error: "short" });
    expect(textProblem("এই মর্মে জানানো যাচ্ছে যে {name} {gpa} পেয়েছে।", P)).toEqual({ error: "unknown", name: "gpa" });
    expect(textProblem("এই মর্মে জানানো যাচ্ছে যে {name} ভালো {ছাত্র}।", P)).toEqual({ error: "braces" });
    expect(textProblem("এই মর্মে জানানো যাচ্ছে যে {name ভালো ছাত্র ছিল।", P)).toEqual({ error: "braces" });
    expect(textProblem("এই মর্মে জানানো যাচ্ছে যে সে ভালো ছাত্র ছিল।", P)).toEqual({ error: "noName" });
    expect(textProblem("ক".repeat(1501) + "{name}", P)).toEqual({ error: "long" });
  });

  it("fills placeholders, wrapping each value; an unknown one stays as written", () => {
    expect(fillText("{name}, পিতা {father} {x}", { name: "রাকিব", father: "করিম" }, (v) => `[${v}]`)).toBe("[রাকিব], পিতা [করিম] {x}");
  });

  it("the prefix: capital English letters, digits, '-'; never '/'", () => {
    for (const ok of ["TC", "CLC", "TC-2", "A1"]) expect([ok, PREFIX_RE.test(ok)]).toEqual([ok, true]);
    for (const bad of ["tc", "T/C", "টিসি", "1TC", "ABCDEFGHIJK", ""]) expect([bad, PREFIX_RE.test(bad)]).toEqual([bad, false]);
  });

  it("the form for one kind: lowercase prefix made capital, empty = default, sentences tidied, errors by box", () => {
    const ok = certificateKindInput("CHARACTER").parse(kindInputFromValues("CHARACTER", { prefix: " ch ", "textNow.bn": "  এই মর্মে প্রত্যয়ন করা যাচ্ছে যে\n {name} ভালো চরিত্রের।  ", "textNow.en": "", "textBefore.bn": "", "textBefore.en": "" }));
    expect(ok).toEqual({ prefix: "CH", texts: { textNow: { bn: "এই মর্মে প্রত্যয়ন করা যাচ্ছে যে {name} ভালো চরিত্রের।" } } });
    expect(certificateKindInput("TC").parse(kindInputFromValues("TC", { prefix: "", "text.bn": "", "text.en": "" }))).toEqual({ prefix: null, texts: {} });
    const bad = certificateKindInput("TC").safeParse(kindInputFromValues("TC", { prefix: "T/C", "text.bn": "", "text.en": "This is to certify that {name} got {gpa}." }));
    expect(bad.success).toBe(false);
    expect(bad.error?.issues.map((i) => [i.path[0], i.message])).toEqual([["prefix", "prefix"], ["text.en", "unknown:gpa"]]);
  });

  it("the letterhead: all optional, length-checked", () => {
    expect(LetterheadInput.parse({ noteBn: " স্থাপিত:  ১৯৬৮ ", signerEn: "" })).toEqual({ noteBn: "স্থাপিত: ১৯৬৮", noteEn: null, signerBn: null, signerEn: null });
    expect(LetterheadInput.safeParse({ signerBn: "ক".repeat(61) }).success).toBe(false);
  });
});
