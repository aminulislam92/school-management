// npm test — the signboard border's choices: a stored or sent value → a known one.
import { describe, expect, it } from "vitest";
import { DEFAULT_SIGNBOARD, parseSignboardForm, signboardBorderOf } from "./signboard";

describe("signboard border", () => {
  it("known values stay; anything else is the default (stored) or refused (the form)", () => {
    expect(signboardBorderOf("BULBS")).toBe("BULBS");
    expect(signboardBorderOf(null)).toBe(DEFAULT_SIGNBOARD);
    expect(signboardBorderOf("FIRE")).toBe("LIGHT");
    expect(parseSignboardForm("STATIC")).toBe("STATIC");
    expect(parseSignboardForm("")).toBeNull();
  });
});
