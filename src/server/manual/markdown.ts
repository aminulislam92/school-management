// The manual's chapters are Markdown files (src/content/manual/bn/*.md) — this reads them, no
// database and no library: a small, safe subset, turned into plain data that manual-body.tsx draws.
//   ---                      the chapter's facts (one "key: value" a line; lists as [a, b])
//   title: ফি আদায়
//   books: [accountant, admin]   (or "staff": every staff book)
//   order: 20                     its place in the book
//   page: /admin/fees/collect     the panel page it explains (the "?" button there opens it)
//   permission: fee.collect       who can do it
//   demo: ACCOUNTANT              "try it in the demo school" logs in as this demo role
//   ---
//   ## A heading, ### a smaller one
//   1. numbered steps   - points
//   > **খেয়াল রাখুন:** a note      (a quote line: a coloured box)
//   ![picture](/manual/x.png)     **bold**, `code`, [a link](/admin/…)
//   ![ভিডিও: ফি আদায়](/manual/videos/fee-collect.webm)   a short video (only from /manual/videos/)
//   ```tour                        the "দেখিয়ে দিন" steps on its page: an element's id, a "|", what to say
//   fee-search | এখানে শিক্ষার্থীর নাম লিখুন
//   ```
// Anything else is plain text: no HTML passes through.

export type Inline = { t: "text"; v: string } | { t: "b"; v: string } | { t: "code"; v: string } | { t: "a"; v: string; href: string };
export type Block =
  | { t: "h2" | "h3"; id: string; v: Inline[] }
  | { t: "p"; v: Inline[] }
  | { t: "ol" | "ul"; items: Inline[][] }
  | { t: "note"; v: Inline[] }
  | { t: "img"; src: string; alt: string }
  | { t: "video"; src: string; alt: string };
export type TourStep = { target: string; text: string };
export type Chapter = {
  slug: string; title: string; books: string[]; order: number;
  page: string | null; permission: string | null; demo: string | null;
  blocks: Block[]; tour: TourStep[];
};

/** "[a, b]" → ["a", "b"]; "a" → ["a"]. */
const list = (v: string) => v.replace(/^\[|\]$/g, "").split(",").map((s) => s.trim()).filter(Boolean);

/** A manual video: only our own files in public/manual/videos (made by scripts/manual-videos.ts). */
export const isManualVideo = (src: string) => /^\/manual\/videos\/[\w-]+\.(webm|mp4)$/.test(src);

/** Only our own pages, web addresses and the manual's pictures: never javascript: or the like. */
export const safeHref = (href: string) => (/^(\/(?!\/)|https?:\/\/|#)/i.test(href) ? href : null);

export function inline(text: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) out.push({ t: "text", v: text.slice(at, m.index) });
    if (m[1] !== undefined) out.push({ t: "b", v: m[1] });
    else if (m[2] !== undefined) out.push({ t: "code", v: m[2] });
    else {
      const href = safeHref(m[4]);
      out.push(href ? { t: "a", v: m[3], href } : { t: "text", v: m[3] });
    }
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ t: "text", v: text.slice(at) });
  return out;
}

/** A heading's anchor: its words joined by "-" (Bangla kept). */
const anchor = (s: string) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/^-+|-+$/g, "");

export function parseChapter(slug: string, raw: string): Chapter {
  const text = raw.replace(/\r\n?/g, "\n");
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  const meta: Record<string, string> = {};
  for (const line of (fm?.[1] ?? "").split("\n")) {
    const m = /^(\w+):\s*(.*)$/.exec(line.trim());
    if (m) meta[m[1]] = m[2].trim();
  }
  const body = fm ? text.slice(fm[0].length) : text;
  const blocks: Block[] = [];
  const tour: TourStep[] = [];
  const lines = body.split("\n");
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ t: "p", v: inline(para.join(" ")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith("```tour")) {
      flush();
      for (i++; i < lines.length && !lines[i].trim().startsWith("```"); i++) {
        const [target, ...rest] = lines[i].split("|");
        if (target.trim() && rest.length) tour.push({ target: target.trim(), text: rest.join("|").trim() });
      }
      continue;
    }
    if (!line) { flush(); continue; }
    const h = /^(#{2,3})\s+(.*)$/.exec(line);
    if (h) { flush(); blocks.push({ t: h[1].length === 2 ? "h2" : "h3", id: anchor(h[2]), v: inline(h[2]) }); continue; }
    const img = /^!\[([^\]]*)\]\((\S+)\)$/.exec(line); // a picture whose address isn't safe is left out altogether
    if (img) {
      flush();
      if (/\.(webm|mp4)$/i.test(img[2])) { if (isManualVideo(img[2])) blocks.push({ t: "video", src: img[2], alt: img[1] }); continue; }
      const src = safeHref(img[2]);
      if (src) blocks.push({ t: "img", src, alt: img[1] });
      continue;
    }
    if (line.startsWith(">")) { flush(); blocks.push({ t: "note", v: inline(line.replace(/^>\s?/, "")) }); continue; }
    const li = /^(\d+[.)]|[-*])\s+(.*)$/.exec(line);
    if (li) {
      flush();
      const kind = /\d/.test(li[1]) ? "ol" : "ul";
      const last = blocks.at(-1);
      if (last && last.t === kind) last.items.push(inline(li[2]));
      else blocks.push({ t: kind, items: [inline(li[2])] });
      continue;
    }
    para.push(line);
  }
  flush();
  return {
    slug, title: meta.title ?? slug, books: list(meta.books ?? ""), order: Number(meta.order) || 999,
    page: meta.page || null, permission: meta.permission || null, demo: meta.demo || null, blocks, tour,
  };
}

/** The chapter whose page is the longest start of this address ("/admin/fees/collect?e=3" → the fee chapter). */
export function chapterForPath<T extends { page: string | null }>(chapters: T[], pathname: string): T | null {
  let best: T | null = null;
  for (const c of chapters) {
    if (!c.page) continue;
    const hit = pathname === c.page || pathname.startsWith(`${c.page}/`);
    if (hit && (!best || c.page.length > best.page!.length)) best = c;
  }
  return best;
}
