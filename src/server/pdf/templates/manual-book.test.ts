// npm test — a manual book as PDF HTML (T24.8): the contents in order, each chapter on its own
// page, steps numbered in Bangla, notes boxed, every word escaped, pictures left out.
import { describe, expect, it } from "vitest";
import { parseChapter } from "@/server/manual/markdown";
import { manualBookHtml } from "./manual-book";

const chapter = parseChapter("x", `---
title: ফি আদায় <b>
books: [accountant]
---
## ধাপে ধাপে

1. **খুঁজুন** চাপুন
2. \`R-2026\` লিখুন

> **খেয়াল রাখুন:** ভুল রসিদ মোছা যায় না।

![ছবি](/manual/a.png)
`);

const page = (bn = true) =>
  manualBookHtml({ name: "হিসাবরক্ষকের সহায়িকা", about: "ফি", school: "আদর্শ <স্কুল>", chapters: [chapter, { title: "দ্বিতীয়", blocks: [] }], fontCss: "", labels: { contents: "সূচিপত্র", printedAt: "প্রিন্ট" }, printedOn: "১৫ ডিসেম্বর", bn });

describe("manual book PDF", () => {
  it("contents, chapters on their own pages, Bangla step numbers, a note box", () => {
    const h = page();
    expect(h).toContain("<li>ফি আদায় &lt;b&gt;</li>");
    expect(h.match(/<section class="chapter">/g)).toHaveLength(2);
    expect(h).toContain("<h2>১. ফি আদায় &lt;b&gt;</h2>");
    expect(h).toContain('<span class="n">২</span>');
    expect(h).toContain("<b>খুঁজুন</b>");
    expect(h).toContain("<code>R-2026</code>");
    expect(h).toContain('<p class="note">');
    expect(h).toContain("আদর্শ &lt;স্কুল&gt;");
  });

  it("no pictures (a PDF loads nothing), Latin numbers when not Bangla", () => {
    expect(page()).not.toContain("<img");
    expect(page(false)).toContain('<span class="n">2</span>');
  });
});
