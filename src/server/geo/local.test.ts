import { describe, expect, it } from "vitest";
import { DISTRICTS, DIVISIONS, UPAZILAS, upazilasOf } from "@/lib/geo/areas";
import { placeLine, placeOk, postOfficesOf, unionsOf } from "./local";

const jamalpur = { division: 8, district: 63, upazila: 475, union: 4400, village: "চরপাড়া", postOffice: "Jamalpur", postCode: "2000" };

describe("Bangladesh's areas", () => {
  it("the whole country: 8 divisions, 64 districts, every district with its upazilas and a city choice", () => {
    expect(DIVISIONS).toHaveLength(8);
    expect(DISTRICTS).toHaveLength(64);
    expect(UPAZILAS.length).toBeGreaterThan(64 + 490);
    for (const d of DISTRICTS) expect(upazilasOf(d.id).length).toBeGreaterThan(1);
    expect(unionsOf(475).map((u) => u.bn)).toContain("দিগপাইত");
    expect(postOfficesOf(475)).toContainEqual({ name: "Jamalpur", code: "2000" });
  });
  it("an address holds together down to the union", () => {
    expect(placeOk(jamalpur)).toBe(true);
    expect(placeOk({ ...jamalpur, union: 1 })).toBe(false); // a union of Cumilla
    expect(placeOk({ ...jamalpur, union: 0 })).toBe(true); // a pourashava ward
    expect(placeOk({ ...jamalpur, upazila: 9063, union: 0 })).toBe(true); // a city area: no unions
    expect(placeOk({ ...jamalpur, upazila: 9063, union: 4400 })).toBe(false);
    expect(placeOk({ ...jamalpur, district: 1 })).toBe(false);
  });
  it("as one line, the way a letter is addressed", () => {
    expect(placeLine(jamalpur)).toBe("চরপাড়া, ডাকঘর: Jamalpur - 2000, দিগপাইত, জামালপুর সদর, জামালপুর");
    expect(placeLine({ ...jamalpur, upazila: 9063, union: 0, postCode: null })).toBe("চরপাড়া, ডাকঘর: Jamalpur, জামালপুর");
  });
});
