// npm test — the manual's Markdown subset: the facts, headings, steps, notes, pictures, the tour; nothing unsafe.
import { describe, expect, it } from "vitest";
import { chapterForPath, inline, parseChapter } from "./markdown";
import { booksFor, expandBooks, ownBook } from "./books";

const RAW = `---
title: ফি আদায়
books: [accountant, admin]
order: 10
page: /admin/fees/collect
permission: fee.collect
demo: ACCOUNTANT
---
শুরুর কথা,
দুই লাইনে।

## ধাপে ধাপে
1. **খুঁজুন** চাপুন
2. টিক দিন
- একটা কথা
> **খেয়াল রাখুন:** সাবধান
![ছবি](/manual/a.png)
![খারাপ](javascript:alert(1))

\`\`\`tour
fee-search | এখানে লিখুন
dues | টিক দিন | দুটো দাগ
\`\`\`
`;

describe("manual markdown", () => {
  it("reads the facts and the blocks", () => {
    const c = parseChapter("fee-collect", RAW);
    expect(c).toMatchObject({ slug: "fee-collect", title: "ফি আদায়", books: ["accountant", "admin"], order: 10, page: "/admin/fees/collect", permission: "fee.collect", demo: "ACCOUNTANT" });
    expect(c.blocks.map((b) => b.t)).toEqual(["p", "h2", "ol", "ul", "note", "img"]);
    expect(c.blocks[0]).toEqual({ t: "p", v: [{ t: "text", v: "শুরুর কথা, দুই লাইনে।" }] });
    expect(c.blocks[1]).toMatchObject({ t: "h2", id: "ধাপে-ধাপে" });
    expect(c.tour).toEqual([{ target: "fee-search", text: "এখানে লিখুন" }, { target: "dues", text: "টিক দিন | দুটো দাগ" }]);
  });

  it("bold, code and links; never a javascript: link", () => {
    expect(inline("**ক** আর `x` আর [খ](/admin)")).toEqual([
      { t: "b", v: "ক" }, { t: "text", v: " আর " }, { t: "code", v: "x" }, { t: "text", v: " আর " }, { t: "a", v: "খ", href: "/admin" },
    ]);
    expect(inline("[খ](javascript:alert(1))")[0]).toEqual({ t: "text", v: "খ" });
  });

  it("a video only from /manual/videos (any other video line is dropped)", () => {
    const v = (line: string) => parseChapter("v", `---\ntitle: ভ\nbooks: [office]\n---\n${line}\n`).blocks;
    expect(v("![ভিডিও: ভর্তি](/manual/videos/student-admit.webm)")).toEqual([{ t: "video", src: "/manual/videos/student-admit.webm", alt: "ভিডিও: ভর্তি" }]);
    expect(v("![x](https://evil.example/a.mp4)")).toEqual([]);
    expect(v("![x](/manual/videos/../a.webm)")).toEqual([]);
  });

  it("the chapter for a page: the longest match", () => {
    const list = [{ page: "/admin/fees" }, { page: "/admin/fees/collect" }, { page: null }];
    expect(chapterForPath(list, "/admin/fees/collect")).toBe(list[1]);
    expect(chapterForPath(list, "/admin/fees/reports")).toBe(list[0]);
    expect(chapterForPath(list, "/admin/feesx")).toBeNull();
  });
});

describe("manual books", () => {
  it("each role its own book; the admin every staff book; 'staff' means all of them", () => {
    expect(booksFor(["ACCOUNTANT"])).toEqual(["accountant"]);
    expect(booksFor(["TEACHER", "LIBRARIAN"])).toEqual(["teacher", "librarian"]);
    expect(booksFor(["ADMIN"])).toEqual(["admin", "office", "accountant", "classTeacher", "teacher", "librarian"]);
    expect(ownBook(["CLASS_TEACHER"])).toBe("classTeacher");
    expect(expandBooks(["staff"])).toHaveLength(6);
    expect(expandBooks(["accountant", "nope"])).toEqual(["accountant"]);
  });
});
