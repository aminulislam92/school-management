import { afterEach, describe, expect, it } from "vitest";
import { envMaintenance, maintenancePage, stoppedByMaintenance } from "./maintenance";
import { currentMaintenance, resetMaintenanceCache } from "./maintenance-state";

const texts = {
  bn: { title: "রক্ষণাবেক্ষণ চলছে", body: "একটু পরে আসুন।", until: "আনুমানিক {time}-এর মধ্যে।", note: "কী হচ্ছে:" },
  en: { title: "Under maintenance", body: "Come back soon.", until: "Back by {time}.", note: "What:" },
};

describe("what maintenance stops", () => {
  it("every page and form of a school's site", () => {
    for (const path of ["/", "/login", "/admin", "/admin/fees/collect", "/portal/results", "/api/pdf/receipt/1", "/api/files/schools/1/logo-a.png", "/api/admission/pay/abc"]) {
      expect(stoppedByMaintenance(path, true)).toBe(true);
    }
  });

  it("not money already paid, the SMS gateway, certificates, or itself", () => {
    for (const path of ["/api/fees/bkash/callback", "/api/fees/sslcommerz/success", "/api/admission/bkash/callback", "/api/admission/sslcommerz/ipn", "/api/fees/spg/return", "/api/admission/spg/return", "/api/sms/webhook/x", "/api/sms/gateway/t", "/api/tls/ask", "/api/maintenance/state"]) {
      expect(stoppedByMaintenance(path, true)).toBe(false);
    }
  });

  it("our main site and /super keep working; the scheduled jobs wait on any host", () => {
    for (const path of ["/", "/login", "/super", "/super/settings"]) expect(stoppedByMaintenance(path, false)).toBe(false);
    expect(stoppedByMaintenance("/api/cron/sms-queue", false)).toBe(true);
    expect(stoppedByMaintenance("/api/cron/late-fees", true)).toBe(true);
    expect(stoppedByMaintenance("/iclock/cdata", false)).toBe(true); // T23.2: the machines send again later
  });

  it("reads MAINTENANCE_MODE", () => {
    for (const v of ["1", "true", "ON", " yes "]) expect(envMaintenance(v)).toBe(true);
    for (const v of ["", "0", "false", "off", undefined]) expect(envMaintenance(v)).toBe(false);
  });
});

describe("the maintenance page", () => {
  it("both languages, the end in Dhaka time, the note escaped", () => {
    const html = maintenancePage({ note: "<script>x</script> & update", until: "2026-11-19T16:00:00.000Z" }, texts, new Date("2026-11-19T14:00:00Z"));
    expect(html).toContain("রক্ষণাবেক্ষণ চলছে");
    expect(html).toContain("Under maintenance");
    expect(html).toContain("22:00"); // 16:00 UTC = 22:00 in Dhaka
    expect(html).toContain("১০:০০"); // the same in Bangla digits (10:00 PM)
    expect(html).toContain("&lt;script&gt;x&lt;/script&gt; &amp; update");
    expect(html.includes("<script>")).toBe(false);
  });

  it("an end that has passed isn't shown", () => {
    const html = maintenancePage({ note: null, until: "2026-11-19T14:54:00.000Z" }, texts, new Date("2026-11-19T14:56:00Z"));
    expect(html.includes("Back by")).toBe(false);
    expect(html.includes("আনুমানিক")).toBe(false);
  });

  it("without a note or an end", () => {
    const html = maintenancePage({ note: null, until: null }, texts);
    expect(html.includes("কী হচ্ছে")).toBe(false);
    expect(html.includes("Back by")).toBe(false);
  });
});

describe("the proxy's view of the switch", () => {
  afterEach(() => resetMaintenanceCache());
  const answer = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

  it("MAINTENANCE_MODE wins without asking", async () => {
    let asked = 0;
    const m = await currentMaintenance({ env: "1", fetchFn: async () => (asked++, new Response("{}")), now: 0 });
    expect(m).toEqual({ on: true, note: null, until: null, source: "env" });
    expect(asked).toBe(0);
  });

  it("asks once per 10 seconds", async () => {
    let asked = 0;
    const fetchFn = async () => (asked++, new Response(JSON.stringify({ on: true, note: "n", until: null })));
    expect(await currentMaintenance({ env: "", fetchFn, now: 1_000 })).toEqual({ on: true, note: "n", until: null, source: "setting" });
    await currentMaintenance({ env: "", fetchFn, now: 9_000 });
    expect(asked).toBe(1);
    await currentMaintenance({ env: "", fetchFn, now: 11_500 });
    expect(asked).toBe(2);
  });

  it("a failed answer keeps the last one (off at start)", async () => {
    expect((await currentMaintenance({ env: "", fetchFn: answer("oops", 500), now: 0 })).on).toBe(false);
    expect((await currentMaintenance({ env: "", fetchFn: answer({ on: true }), now: 20_000 })).on).toBe(true);
    expect((await currentMaintenance({ env: "", fetchFn: async () => Promise.reject(new Error("down")), now: 40_000 })).on).toBe(true);
    expect((await currentMaintenance({ env: "", fetchFn: answer({ nonsense: 1 }), now: 60_000 })).on).toBe(true);
  });
});
