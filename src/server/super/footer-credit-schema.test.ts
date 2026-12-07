import { describe, expect, it } from "vitest";
import { FOOTER_CREDIT_DEFAULT, parseFooterCredit } from "./footer-credit-schema";

const form = (o: Record<string, string> = {}) => parseFooterCredit((k) => ({ on: "on", text: " Designed &  Developed by ", name: "Diverce IT", url: "diverceit.com", ...o } as Record<string, string>)[k] ?? null);

describe("the website's credit line", () => {
  it("the default is Diverce IT, linked to its site", () => {
    expect(FOOTER_CREDIT_DEFAULT).toEqual({ on: true, text: "Designed & Developed by", name: "Diverce IT", url: "https://diverceit.com" });
  });
  it("spaces tidied; a bare domain gets https://; empty link: the name alone", () => {
    expect(form()).toEqual({ ok: true, value: FOOTER_CREDIT_DEFAULT });
    expect(form({ url: "https://www.diverceit.com/school/" })).toMatchObject({ ok: true, value: { url: "https://www.diverceit.com/school/" } });
    expect(form({ url: "" })).toMatchObject({ ok: true, value: { url: null } });
  });
  it("switched off keeps the words; a name is needed only when on", () => {
    expect(form({ on: "", name: "" })).toMatchObject({ ok: true, value: { on: false, name: "" } });
    expect(form({ name: "" })).toEqual({ ok: false, error: "name" });
  });
  it("refuses tags, long words and links that aren't web addresses", () => {
    expect(form({ text: "<b>by</b>" })).toEqual({ ok: false, error: "text" });
    expect(form({ name: "x".repeat(61) })).toEqual({ ok: false, error: "name" });
    expect(form({ url: "javascript:alert(1)" })).toEqual({ ok: false, error: "url" });
    expect(form({ url: "localhost" })).toEqual({ ok: false, error: "url" });
  });
});
