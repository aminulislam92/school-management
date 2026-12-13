// The home page slider's animation, as the school picks it (website settings). No database: the
// form, the server and the slider share it.
//   FADE        one picture fades into the next (the default)
//   SLIDE       the next slides in from the right and pushes the old one out
//   ZOOM        a slow zoom (100% → 108%) while the picture shows, fading into the next
//   ZOOM_SLIDE  the slow zoom, and sliding from one to the next
// A zoom cuts a little off the edges: banners with words on them are better with FADE or SLIDE.
// Visitors whose device asks for less motion always get a slow fade.

export const SLIDER_EFFECTS = ["FADE", "SLIDE", "ZOOM", "ZOOM_SLIDE"] as const;
export type SliderEffect = (typeof SLIDER_EFFECTS)[number];
export const SLIDER_SECONDS = [3, 5, 7, 10] as const;
export const DEFAULT_SLIDER = { effect: "FADE" as SliderEffect, seconds: 5 };

/** A stored or sent value → a known effect (anything else: the default). */
export const sliderEffectOf = (v: unknown): SliderEffect => (SLIDER_EFFECTS as readonly unknown[]).includes(v) ? (v as SliderEffect) : DEFAULT_SLIDER.effect;
/** A stored or sent value → one of the offered times (anything else: the default). */
export const sliderSecondsOf = (v: unknown): number => {
  const n = Number(v);
  return (SLIDER_SECONDS as readonly number[]).includes(n) ? n : DEFAULT_SLIDER.seconds;
};

export const slides = (effect: SliderEffect) => effect === "SLIDE" || effect === "ZOOM_SLIDE";
export const zooms = (effect: SliderEffect) => effect === "ZOOM" || effect === "ZOOM_SLIDE";

/** The form: both values must be ones we offer. */
export function parseSliderForm(effect: string, seconds: string): { ok: true; data: { effect: SliderEffect; seconds: number } } | { ok: false } {
  if (!(SLIDER_EFFECTS as readonly string[]).includes(effect) || !(SLIDER_SECONDS as readonly number[]).includes(Number(seconds))) return { ok: false };
  return { ok: true, data: { effect: effect as SliderEffect, seconds: Number(seconds) } };
}
