import { describe, expect, it } from "vitest";
import { defaultSide, isDefaultSide, resolveSide, sideList, sideListSchema, sideUrl, type SideContext } from "./side-links";

const ctx: SideContext = { admission: false, teachers: true, committee: false, facilities: true, gallery: false, board: "Dhaka" };

describe("side links", () => {
  it("shows the default lists when nothing is stored, or what is stored can't be read", () => {
    expect(sideList(null, "left")).toEqual(defaultSide("left"));
    expect(sideList([{ key: "nope" }], "right")).toEqual(defaultSide("right"));
    expect(sideList([{ key: "gallery" }], "left")).toEqual([{ key: "gallery" }]);
  });

  it("leaves out what the site doesn't have, and follows the board", () => {
    const left = resolveSide(defaultSide("left"), ctx).map((l) => l.id);
    expect(left).toEqual(["notices", "results", "routine", "contact"]); // no online admission now
    const right = resolveSide(defaultSide("right"), ctx);
    expect(right.find((l) => l.id === "board")).toMatchObject({ href: "https://dhakaeducationboard.gov.bd", labelKey: "boardSite.Dhaka", external: true });
    expect(resolveSide(defaultSide("right"), { ...ctx, board: null }).some((l) => l.id === "board")).toBe(false);
    expect(resolveSide([{ key: "directorate" }], { ...ctx, board: "Madrasah" })[0]).toMatchObject({ href: "https://dme.gov.bd", labelKey: "side.item.dme" });
  });

  it("keeps the school's own links, its own pages on the same tab", () => {
    const own = resolveSide([{ label: "ভর্তি ফরম", url: "/notices/12" }, { label: "উপজেলা", url: "https://example.gov.bd/" }], ctx);
    expect(own).toEqual([
      { id: "own-0", href: "/notices/12", external: false, label: "ভর্তি ফরম" },
      { id: "own-1", href: "https://example.gov.bd/", external: true, label: "উপজেলা" },
    ]);
  });

  it("takes only real addresses", () => {
    expect(sideUrl("example.gov.bd")).toBe("https://example.gov.bd/");
    expect(sideUrl("/gallery")).toBe("/gallery");
    expect(sideUrl("//evil.com")).toBeNull();
    expect(sideUrl("javascript:alert(1)")).toBeNull();
    expect(sideUrl("localhost")).toBeNull();
  });

  it("checks a list from the form: limits, a built-in link once", () => {
    expect(sideListSchema.safeParse([{ key: "notices" }, { key: "notices" }]).success).toBe(false);
    expect(sideListSchema.safeParse(Array.from({ length: 11 }, (_, i) => ({ label: `x${i}`, url: "/notices" }))).success).toBe(false);
    expect(sideListSchema.safeParse([{ label: " ", url: "/x" }]).success).toBe(false);
    expect(sideListSchema.safeParse([{ label: "x", url: "ftp://a.b" }]).success).toBe(false);
    expect(isDefaultSide(defaultSide("left"), "left")).toBe(true);
    expect(isDefaultSide([{ key: "notices" }], "left")).toBe(false);
  });
});

describe("the results link", () => {
  it("opens the website's result search while it is on, else the portal's results", () => {
    const href = (results: boolean) => resolveSide([{ key: "results" }], { ...ctx, results })[0].href;
    expect([href(true), href(false)]).toEqual(["/results", "/portal/results"]);
  });
});
