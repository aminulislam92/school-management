import { describe, expect, it } from "vitest";
import { escapeHtml, html, trusted } from "./html";

describe("html``", () => {
  it("escapes every value, so text can't become markup", () => {
    const name = `"><img src=x onerror=alert(1)> & রহিম`;
    expect(String(html`<p title="${name}">${name}</p>`)).toBe(
      '<p title="&quot;&gt;&lt;img src=x onerror=alert(1)&gt; &amp; রহিম">&quot;&gt;&lt;img src=x onerror=alert(1)&gt; &amp; রহিম</p>',
    );
    expect(escapeHtml("'")).toBe("&#39;");
  });

  it("nests, joins lists, and skips empty values", () => {
    const rows = ["ক", "<খ>"].map((x) => html`<li>${x}</li>`);
    expect(String(html`<ul>${rows}</ul>${null}${undefined}${false}${0}`)).toBe("<ul><li>ক</li><li>&lt;খ&gt;</li></ul>0");
  });

  it("only trusted() markup passes as it is", () => {
    expect(String(html`<div>${trusted("<svg/>")}</div><div>${"<svg/>"}</div>`)).toBe("<div><svg/></div><div>&lt;svg/&gt;</div>");
  });
});
