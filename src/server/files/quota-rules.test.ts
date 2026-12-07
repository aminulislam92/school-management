// npm test — the storage limit's rules (T18.2) and the plan form's storage field.
import { describe, expect, it } from "vitest";
import { parsePlanForm } from "@/server/super/plan-schema";
import { alertStep, MB, sizeParts, storageState } from "./quota-rules";

describe("storageState", () => {
  it("no limit → none; below 80% ok; from 80% warn; at the limit full", () => {
    expect(storageState(10 * MB, null).level).toBe("none");
    expect(storageState(399 * MB, 500).level).toBe("ok");
    expect(storageState(400 * MB, 500).level).toBe("warn");
    expect(storageState(500 * MB, 500).level).toBe("full");
    expect(storageState(600 * MB, 500)).toEqual({ level: "full", share: 1.2, limitBytes: 500 * MB });
  });
});

describe("alertStep", () => {
  it("80 from 80%, 100 from the limit, null below", () => {
    expect([alertStep(0.79), alertStep(0.8), alertStep(0.99), alertStep(1), alertStep(1.5)]).toEqual([null, 80, 80, 100, 100]);
  });
});

describe("sizeParts", () => {
  it("MB below 1 GB, GB from 1 GB, one decimal", () => {
    expect(sizeParts(250.44 * MB)).toEqual({ n: 250.4, unit: "MB" });
    expect(sizeParts(2048 * MB)).toEqual({ n: 2, unit: "GB" });
    expect(sizeParts(1536 * MB)).toEqual({ n: 1.5, unit: "GB" });
  });
});

describe("the plan form's storage field", () => {
  const form = (storageMb: string) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ name: "Basic", price: "1000", billingCycle: "MONTHLY", maxStudents: "300", storageMb })) f.set(k, v);
    return parsePlanForm(f);
  };
  it("empty → no limit; a whole number → MB; commas allowed", () => {
    expect(form("").data?.storageMb).toBeNull();
    expect(form("2048").data?.storageMb).toBe(2048);
    expect(form("10,240").data?.storageMb).toBe(10240);
  });
  it("zero, decimals, words and more than 1 TB are refused", () => {
    for (const bad of ["0", "1.5", "abc", "-5", "1048577"]) expect(form(bad).success).toBe(false);
  });
});
