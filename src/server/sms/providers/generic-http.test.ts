import { describe, expect, it } from "vitest";
import { checkTemplate, genericHttp } from "./generic-http";

const cfg = { apiUrl: "https://sms.example.com/api/send?api_key={api_key}&senderid={sender_id}&number={to}&message={message}", apiKey: "k&y=1", senderId: "8809601", isMasking: false, successText: null };
const msg = { id: 1, to: "01712345678", body: "রহিম অনুপস্থিত & ok", parts: 1, purpose: "ABSENT" as const };

describe("generic HTTP provider", () => {
  it("fills the address, every value URL-encoded (Bangla too)", () => {
    const r = genericHttp.buildRequest(cfg, msg);
    const u = new URL(r.url);
    expect(r.method).toBe("GET");
    expect([u.searchParams.get("api_key"), u.searchParams.get("number"), u.searchParams.get("message"), u.searchParams.get("senderid")]).toEqual(["k&y=1", "8801712345678", "রহিম অনুপস্থিত & ok", "8809601"]);
    expect(genericHttp.buildRequest({ ...cfg, apiUrl: "https://x.com/s?to={to_local}&m={message}" }, msg).url).toBe("https://x.com/s?to=01712345678&m=" + encodeURIComponent(msg.body));
  });

  it("reads the reply: 2xx (with the success text, if set) = sent; 5xx retries; 4xx doesn't", () => {
    expect(genericHttp.parseResponse(200, '{"response_code":202,"message_id":"88231"}', cfg)).toEqual({ ok: true, status: "SENT", externalId: "88231" });
    expect(genericHttp.parseResponse(200, '{"response_code":1007}', { ...cfg, successText: '"response_code":202' })).toMatchObject({ ok: false, retry: false });
    expect(genericHttp.parseResponse(503, "busy", cfg)).toMatchObject({ ok: false, retry: true });
    expect(genericHttp.parseResponse(401, "bad key", cfg)).toMatchObject({ ok: false, retry: false, error: "HTTP 401: bad key" });
  });

  it("checks the address the super admin pastes", () => {
    expect(checkTemplate(cfg.apiUrl)).toEqual({ ok: true });
    expect(checkTemplate("https://x.com/send?number={to}")).toEqual({ ok: false, error: "placeholders" });
    expect(checkTemplate("ftp://x.com/{to}{message}")).toEqual({ ok: false, error: "url" });
    expect(checkTemplate("not a url {to} {message}")).toEqual({ ok: false, error: "url" });
  });
});
