import { describe, expect, it } from "vitest";
import { parseConfigForm } from "./config-schema";

describe("result config form", () => {
  it("annual only: needs the exam", () => {
    expect(parseConfigForm({ method: "FINAL_ONLY", finalExamId: "7", gradeScaleId: "1", "weight:3": "30" })).toEqual({ ok: true, data: { method: "FINAL_ONLY", finalExamId: 7, gradeScaleId: 1, weights: [] } });
    expect(parseConfigForm({ method: "FINAL_ONLY", finalExamId: "", gradeScaleId: "1" })).toEqual({ ok: false, errors: { finalExamId: "finalExam" } });
  });

  it("weighted: empty boxes are left out, Bangla digits, must add up to 100", () => {
    expect(parseConfigForm({ method: "WEIGHTED", gradeScaleId: "1", "weight:3": "৩০", "weight:4": "", "weight:5": "70" })).toEqual({
      ok: true, data: { method: "WEIGHTED", finalExamId: null, gradeScaleId: 1, weights: [{ examId: 3, weight: 30 }, { examId: 5, weight: 70 }] },
    });
    expect(parseConfigForm({ method: "WEIGHTED", gradeScaleId: "1", "weight:3": "30", "weight:5": "60" })).toEqual({ ok: false, errors: { weights: "notHundred" }, total: 90 });
    expect(parseConfigForm({ method: "WEIGHTED", gradeScaleId: "1", "weight:3": "100" })).toEqual({ ok: false, errors: { weights: "tooFew" }, total: undefined });
    expect(parseConfigForm({ method: "WEIGHTED", gradeScaleId: "1", "weight:3": "abc" })).toMatchObject({ ok: false, errors: { weights: "weightNumber" } });
  });

  it("method and scale", () => {
    expect(parseConfigForm({ method: "AVERAGE", gradeScaleId: "" })).toEqual({ ok: false, errors: { method: "method", gradeScaleId: "scale" }, total: undefined });
  });
});
