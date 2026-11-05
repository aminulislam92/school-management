import { describe, expect, it } from "vitest";
import { gatewayRoom, nextMorning, routeMessage } from "./schedule";

const at = (iso: string) => new Date(iso);

describe("waiting messages go in the morning", () => {
  it("09:00 Dhaka: today before 9, tomorrow after", () => {
    expect(nextMorning(at("2026-11-06T01:30:00+06:00")).toISOString()).toBe("2026-11-06T03:00:00.000Z"); // 09:00 Dhaka
    expect(nextMorning(at("2026-11-06T21:10:00+06:00")).toISOString()).toBe("2026-11-07T03:00:00.000Z");
    expect(nextMorning(at("2026-11-06T09:00:00+06:00")).toISOString()).toBe("2026-11-07T03:00:00.000Z");
  });
});

describe("routing one message", () => {
  const now = at("2026-11-06T14:00:00+06:00");
  it("phones when there is room; urgent ones go by the provider when not; others wait", () => {
    expect(routeMessage(["MOBILE_GATEWAY", "PROVIDER_API"], 2, 5, now)).toEqual({ to: "gateway" });
    expect(routeMessage(["MOBILE_GATEWAY", "PROVIDER_API"], 2, 1, now)).toEqual({ to: "provider" });
    expect(routeMessage(["MOBILE_GATEWAY"], 2, 1, now)).toEqual({ to: "wait", until: at("2026-11-07T09:00:00+06:00") });
    expect(routeMessage(["PROVIDER_API", "MOBILE_GATEWAY"], 1, 0, now)).toEqual({ to: "provider" });
  });
  it("SIM room: limits minus sent today minus what phones still hold", () => {
    expect(gatewayRoom([{ dailyLimit: 190, sentToday: 150 }, { dailyLimit: 190, sentToday: 200 }, { dailyLimit: 190, sentToday: 0 }], 30)).toBe(200);
    expect(gatewayRoom([{ dailyLimit: 190, sentToday: 190 }], 5)).toBe(0);
    expect(gatewayRoom([], 0)).toBe(0);
  });
});
