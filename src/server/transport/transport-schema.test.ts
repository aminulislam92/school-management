import { describe, expect, it } from "vitest";
import { endDayError, paperState, papersToWarn, parseAssign, parseRouteNotice, parseHm, parseRoute, parseStops, parseVehicle, seatsLeft, stopsText, worstPaper } from "./transport-schema";

const vehicle = (o: Record<string, string> = {}) => parseVehicle((k) => ({ number: "ঢাকা মেট্রো-জ ১১-২২৩৩", kind: "BUS", seats: "৪০", driverPhone: "+880 1711-000111", fitnessUntil: "2027-03-31", ...o } as Record<string, string>)[k] ?? null);
const route = (o: Record<string, string> = {}) => parseRoute((k) => ({ name: "মিরপুর রুট", vehicleId: "3", morningStart: "6:45", stops: "মিরপুর ১০, 06:45, 14:10\nকাজীপাড়া | ০৬:৫৫\n\nশেওড়াপাড়া", ...o } as Record<string, string>)[k] ?? null);

describe("transport forms (T17.1)", () => {
  it("times: 24-hour, Bangla digits, a dot; empty is none; nonsense is refused", () => {
    expect(["7:5", "০৭:০৫", "07.05", "23:59", ""].map(parseHm)).toEqual(["07:05", "07:05", "07:05", "23:59", null]);
    expect(["24:00", "7", "7:60", "x"].map(parseHm)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("a vehicle: Bangla seats, the phone made plain, papers' dates; each mistake names its field", () => {
    expect(vehicle()).toEqual({ ok: true, value: {
      number: "ঢাকা মেট্রো-জ ১১-২২৩৩", kind: "BUS", seats: 40, driverName: null, driverPhone: "01711000111", helperName: null, helperPhone: null,
      fitnessUntil: "2027-03-31", taxTokenUntil: null, routePermitUntil: null, insuranceUntil: null, notes: null,
    } });
    expect(vehicle({ seats: "0" })).toEqual({ ok: false, error: "seats" });
    expect(vehicle({ seats: "101" })).toEqual({ ok: false, error: "seats" });
    expect(vehicle({ kind: "TRAIN" })).toEqual({ ok: false, error: "kind" });
    expect(vehicle({ helperPhone: "12345" })).toEqual({ ok: false, error: "helperPhone" });
    expect(vehicle({ insuranceUntil: "2027-02-30" })).toEqual({ ok: false, error: "insuranceUntil" });
    expect(vehicle({ number: " " })).toEqual({ ok: false, error: "number" });
  });

  it("stops: one a line in order, times optional, the same name twice refused, the line said", () => {
    expect(parseStops("ক, 6:45, 14:10\nখ | ০৬:৫৫\n\nগ")).toEqual({ ok: true, value: [
      { name: "ক", morningTime: "06:45", afternoonTime: "14:10" }, { name: "খ", morningTime: "06:55", afternoonTime: null }, { name: "গ", morningTime: null, afternoonTime: null },
    ] });
    expect(parseStops("ক\nখ, 6:99")).toEqual({ ok: false, error: "stops:2" });
    expect(parseStops("ক, 1:00, 2:00, 3:00")).toEqual({ ok: false, error: "stops:1" });
    expect(parseStops("Mirpur\nmirpur")).toEqual({ ok: false, error: "stopTwice:2" });
    expect(parseStops(Array.from({ length: 61 }, (_, i) => `S${i}`).join("\n"))).toEqual({ ok: false, error: "tooManyStops:60" });
    expect(stopsText([{ name: "ক", morningTime: "06:45", afternoonTime: null }, { name: "খ", morningTime: null, afternoonTime: null }])).toBe("ক, 06:45\nখ");
  });

  it("a route: the name, a vehicle id or none, the start times, the stops", () => {
    expect(route()).toMatchObject({ ok: true, value: { name: "মিরপুর রুট", vehicleId: 3, morningStart: "06:45", afternoonStart: null } });
    expect(route({ vehicleId: "" })).toMatchObject({ ok: true, value: { vehicleId: null } });
    expect(route({ vehicleId: "x" })).toEqual({ ok: false, error: "vehicleId" });
    expect(route({ afternoonStart: "25:00" })).toEqual({ ok: false, error: "afternoonStart" });
    expect(route({ stops: "ক\nক" })).toEqual({ ok: false, error: "stopTwice:2" });
  });

  it("papers: ended, ending within 30 days, fine, not given; the worst for the list", () => {
    const today = "2026-12-05";
    expect(["2026-12-04", "2026-12-05", "2027-01-04", "2027-01-05", null].map((d) => paperState(d, today))).toEqual(["expired", "soon", "soon", "ok", "none"]);
    expect(worstPaper({ fitnessUntil: "2027-06-01", taxTokenUntil: "2026-12-20", routePermitUntil: null, insuranceUntil: null }, today)).toBe("soon");
    expect(worstPaper({ fitnessUntil: null, taxTokenUntil: null, routePermitUntil: null, insuranceUntil: null }, today)).toBe("none");
  });

  it("adding a rider: a Student ID (Bangla digits), a stop, a real first day; the last day not before it; seats left", () => {
    const a = (o: Record<string, string>) => parseAssign((k) => ({ studentCode: " ২০২৬০০১২ ", stopId: "4", startedOn: "2026-12-05", ...o } as Record<string, string>)[k] ?? null);
    expect(a({})).toEqual({ ok: true, value: { studentCode: "20260012", stopId: 4, startedOn: "2026-12-05" } });
    expect([a({ studentCode: "" }), a({ stopId: "0" }), a({ startedOn: "2026-02-30" })]).toEqual([{ ok: false, error: "studentCode" }, { ok: false, error: "stopId" }, { ok: false, error: "startedOn" }]);
    expect([endDayError("2026-12-05", "2026-12-05"), endDayError("2026-12-04", "2026-12-05"), endDayError("x", "2026-12-05")]).toEqual([null, "endedOn", "endedOn"]);
    expect([seatsLeft(40, 38), seatsLeft(40, 41), seatsLeft(null, 0)]).toEqual([2, 0, 0]);
  });

  it("a message to a route: 2–300 characters, the whole route or a stop, SMS only when ticked", () => {
    const n = (o: Record<string, string>) => parseRouteNotice((k) => ({ body: "  বাস আজ   ২০ মিনিট দেরিতে  ", ...o } as Record<string, string>)[k] ?? null);
    expect(n({})).toEqual({ ok: true, value: { body: "বাস আজ ২০ মিনিট দেরিতে", stopId: null, sms: false } });
    expect(n({ stopId: "7", sms: "on" })).toEqual({ ok: true, value: { body: "বাস আজ ২০ মিনিট দেরিতে", stopId: 7, sms: true } });
    expect([n({ body: "x" }), n({ body: "ক".repeat(301) }), n({ stopId: "x" })]).toEqual([{ ok: false, error: "body" }, { ok: false, error: "body" }, { ok: false, error: "stopId" }]);
  });

  it("papers to warn about: ended or within 30 days, the soonest first, with the days left", () => {
    expect(papersToWarn({ fitnessUntil: "2026-12-01", taxTokenUntil: "2026-12-20", routePermitUntil: "2027-06-01", insuranceUntil: null }, "2026-12-05")).toEqual([
      { paper: "fitnessUntil", until: "2026-12-01", state: "expired", days: -4 },
      { paper: "taxTokenUntil", until: "2026-12-20", state: "soon", days: 15 },
    ]);
  });
});
