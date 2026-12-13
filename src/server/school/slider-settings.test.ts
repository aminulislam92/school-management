import { describe, expect, it } from "vitest";
import { parseSliderForm, sliderEffectOf, sliderSecondsOf, slides, zooms } from "./slider-settings";

describe("slider animation settings", () => {
  it("only the effects and times we offer; anything else falls back to a fade every 5 seconds", () => {
    expect(parseSliderForm("ZOOM_SLIDE", "7")).toEqual({ ok: true, data: { effect: "ZOOM_SLIDE", seconds: 7 } });
    expect(parseSliderForm("SPIN", "5")).toEqual({ ok: false });
    expect(parseSliderForm("FADE", "4")).toEqual({ ok: false });
    expect([sliderEffectOf("SLIDE"), sliderEffectOf("x"), sliderEffectOf(null)]).toEqual(["SLIDE", "FADE", "FADE"]);
    expect([sliderSecondsOf(10), sliderSecondsOf("3"), sliderSecondsOf(99)]).toEqual([10, 3, 5]);
  });

  it("which effects slide and which zoom", () => {
    expect(["FADE", "SLIDE", "ZOOM", "ZOOM_SLIDE"].map((e) => [slides(e as never), zooms(e as never)])).toEqual([[false, false], [true, false], [false, true], [true, true]]);
  });
});
