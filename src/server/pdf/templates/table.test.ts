import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { isWide, tableHtml } from "./table";

const base = {
  sheetName: "s", title: "স্কুল — তালিকা", subtitle: ["মোট ২টি"],
  columns: [{ header: "নাম", width: 20 }, { header: "ID", width: 10, kind: "text" as const }, { header: "টাকা", width: 10, kind: "number" as const }, { header: "তারিখ", width: 12, kind: "date" as const }],
  rows: [["<script>x</script>", 2026, 1500.5, new Date("2026-11-06T00:00:00Z")], ["রহিম", "007", null, null]],
};
const render = (t = base) => tableHtml({ table: t, fontCss: "", number: (n) => `#${n}`, date: (d) => d.toISOString().slice(0, 10) });

describe("tableHtml", () => {
  it("escapes text and formats cells by column kind", () => {
    const h = render();
    expect(h).not.toContain("<script>x");
    expect(h).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(h).toContain(">2026<"); // a code stays as typed (no Bangla digits)
    expect(h).toContain(">#1500.5<");
    expect(h).toContain(">2026-11-06<");
    expect(h).toContain("<thead>");
    expect(h).toContain("স্কুল — তালিকা");
  });
  it("portrait for narrow tables, landscape for wide ones", () => {
    expect(isWide(base)).toBe(false);
    expect(render()).toContain("A4 portrait");
    const wide = { ...base, columns: [...base.columns, { header: "x", width: 80 }] };
    expect(isWide(wide)).toBe(true);
    expect(render(wide)).toContain("A4 landscape");
  });
  it("an empty list says so", () => {
    expect(render({ ...base, rows: [] })).toContain('class="empty"');
  });
});
