import { describe, expect, it } from "vitest";
import { DemoRequestInput, offerShows, parseProductSite, planPrice, whatsappNumber, type ProductSiteField } from "./product-site-schema";

const form = (v: Partial<Record<ProductSiteField, string>>) => (k: ProductSiteField) => v[k] ?? null;
const ok = { pricePerStudent: "5", yearFreeMonths: "0", salesPhone: "01740855599", salesEmail: "Info@Diverceit.net" };

describe("product website price", () => {
  it("a month is students × price; a year is 12 months less the free ones", () => {
    expect(planPrice(500, { pricePerStudent: 5, yearFreeMonths: 0 })).toEqual({ month: 2500, year: 30000 });
    expect(planPrice(500, { pricePerStudent: 5, yearFreeMonths: 2 })).toEqual({ month: 2500, year: 25000 });
    expect(planPrice(-3, { pricePerStudent: 5, yearFreeMonths: 0 })).toEqual({ month: 0, year: 0 });
  });

  it("the settings form: whole taka 1–100, 0–6 free months, a Bangladeshi mobile, an email (both may be empty)", () => {
    expect(parseProductSite(form(ok))).toEqual({
      ok: true,
      value: { pricePerStudent: 5, yearFreeMonths: 0, salesPhone: "01740855599", salesEmail: "info@diverceit.net", offerOn: false, offerTitle: null, offerBody: null, offerEndsAt: null },
    });
    expect(parseProductSite(form({ ...ok, pricePerStudent: "৭", yearFreeMonths: "২" }))).toMatchObject({ ok: true, value: { pricePerStudent: 7, yearFreeMonths: 2 } });
    expect(parseProductSite(form({ ...ok, salesPhone: "", salesEmail: "" }))).toMatchObject({ ok: true, value: { salesPhone: null, salesEmail: null } });
    for (const [k, bad] of [["pricePerStudent", "0"], ["pricePerStudent", "101"], ["pricePerStudent", "4.5"], ["yearFreeMonths", "7"], ["salesPhone", "12345"], ["salesEmail", "not-mail"]] as const) {
      expect(parseProductSite(form({ ...ok, [k]: bad }))).toEqual({ ok: false, error: k });
    }
  });

  it("the offer pop-up: a ticked box, a heading and words (tidied; empty → the defaults), a last day", () => {
    const r = parseProductSite(form({ ...ok, offerOn: "on", offerTitle: "  ডিসেম্বর   অফার ", offerBody: "সেটআপ ফ্রি", offerEndsAt: "2026-12-31" }));
    expect(r).toMatchObject({ ok: true, value: { offerOn: true, offerTitle: "ডিসেম্বর অফার", offerBody: "সেটআপ ফ্রি", offerEndsAt: "2026-12-31" } });
    expect(parseProductSite(form({ ...ok, offerTitle: "", offerBody: " " }))).toMatchObject({ ok: true, value: { offerOn: false, offerTitle: null, offerBody: null } });
    for (const [k, bad] of [["offerTitle", "ক".repeat(101)], ["offerTitle", "<b>অফার</b>"], ["offerBody", "খ".repeat(401)], ["offerEndsAt", "2026-02-30"], ["offerEndsAt", "31/12/2026"]] as const) {
      expect(parseProductSite(form({ ...ok, [k]: bad }))).toEqual({ ok: false, error: k });
    }
  });

  it("the offer shows while switched on and its last day (Dhaka) not past", () => {
    expect(offerShows({ offerOn: true, offerEndsAt: null }, "2026-12-22")).toBe(true);
    expect(offerShows({ offerOn: true, offerEndsAt: "2026-12-22" }, "2026-12-22")).toBe(true);
    expect(offerShows({ offerOn: true, offerEndsAt: "2026-12-21" }, "2026-12-22")).toBe(false);
    expect(offerShows({ offerOn: false, offerEndsAt: null }, "2026-12-22")).toBe(false);
  });

  it("WhatsApp link number", () => {
    expect(whatsappNumber("01740855599")).toBe("8801740855599");
    expect(whatsappNumber("+8801740855599")).toBe("8801740855599");
  });
});

describe("free demo request", () => {
  const base = { name: " রহিম  উদ্দিন ", school: "আদর্শ উচ্চ বিদ্যালয়", district: "", students: "৫০০", phone: "০১৭১১২২৩৩৪৪", message: "" };
  it("cleans the words, reads Bangla digits, leaves optional ones empty", () => {
    expect(DemoRequestInput.parse(base)).toEqual({ name: "রহিম উদ্দিন", school: "আদর্শ উচ্চ বিদ্যালয়", district: null, students: 500, phone: "01711223344", message: null });
    expect(DemoRequestInput.parse({ ...base, students: "" }).students).toBeNull();
  });
  it("refuses a missing name or school, a wrong mobile, a silly count, and HTML", () => {
    const issue = (over: Partial<typeof base>) => DemoRequestInput.safeParse({ ...base, ...over }).error?.issues.map((i) => `${String(i.path[0])}:${i.message}`);
    expect(issue({ name: " " })).toEqual(["name:required"]);
    expect(issue({ school: "ab" })).toEqual(["school:required"]);
    expect(issue({ phone: "12345" })).toEqual(["phone:phone"]);
    expect(issue({ students: "0" })).toEqual(["students:invalid"]);
    expect(issue({ message: "<script>" })).toEqual(["message:invalid"]);
  });
});
