import { describe, expect, it } from "vitest";
import { parseVerification } from "./google-verification-rules";

const CODE = "rXOxyZounnZasA8Z7oaD3c14JdjS9aKSWvsR1EbUSIQ";
describe("parseVerification", () => {
  it("keeps only the code from the tag or the code itself", () => {
    expect(parseVerification(`<meta name="google-site-verification" content="${CODE}" />`)).toEqual({ ok: true, code: CODE });
    expect(parseVerification(`  ${CODE} `)).toEqual({ ok: true, code: CODE });
    expect(parseVerification("")).toEqual({ ok: true, code: null });
  });
  it("refuses another tag or something that isn't a code", () => {
    expect(parseVerification(`<meta name="msvalidate.01" content="${CODE}" />`)).toEqual({ ok: false });
    expect(parseVerification("abc")).toEqual({ ok: false });
    expect(parseVerification(`${CODE}"><script>`)).toEqual({ ok: false });
  });
});
