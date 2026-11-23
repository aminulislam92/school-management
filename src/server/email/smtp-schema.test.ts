import { describe, expect, it } from "vitest";
import { isLocalHost, isPrivateIp, parseSmtpForm, secureFor } from "./smtp-schema";
import { storedConfig } from "./smtp-config";

const good = { host: "smtp-relay.brevo.com", port: "587", security: "starttls", user: "abc@smtp-brevo.com", password: "key-1", from: "No-Reply@Example.com", fromName: "Diverce IT" };
const form = (over: Partial<typeof good> = {}, opts = {}) => parseSmtpForm((k) => ({ ...good, ...over })[k] ?? null, opts);

describe("the mail server form (T6.13)", () => {
  it("takes a real server; the sender lower-cased; a blank password keeps the saved one", () => {
    expect(form()).toEqual({ ok: true, value: { host: "smtp-relay.brevo.com", port: 587, security: "starttls", user: "abc@smtp-brevo.com", password: "key-1", from: "no-reply@example.com", fromName: "Diverce IT" } });
    expect(form({ password: "", port: "৪৬৫" })).toMatchObject({ ok: true, value: { password: null, port: 465 } });
  });

  it("refuses this server and its private network, unless developing", () => {
    for (const host of ["localhost", "127.0.0.1", "10.0.0.5", "192.168.1.10", "172.20.0.2", "169.254.169.254", "mail.internal", "[::1]", "x"]) expect(form({ host })).toEqual({ ok: false, error: "host" });
    expect(form({ host: "localhost" }, { allowLocal: true })).toMatchObject({ ok: true });
    expect(form({ host: "127.0.0.1" }, { allowLocal: true })).toMatchObject({ ok: true });
  });

  it("no line breaks anywhere (nothing slipped into the headers); the other checks", () => {
    expect(form({ fromName: "A\r\nBcc: x@y.z" })).toEqual({ ok: false, error: "fromName" });
    expect(form({ from: "a@b.co\nBcc: x@y.z" })).toEqual({ ok: false, error: "from" });
    expect(form({ port: "0" })).toEqual({ ok: false, error: "port" });
    expect(form({ port: "70000" })).toEqual({ ok: false, error: "port" });
    expect(form({ security: "ssl" })).toEqual({ ok: false, error: "security" });
    expect(form({ from: "nope" })).toEqual({ ok: false, error: "from" });
    expect(form({ fromName: "x".repeat(61) })).toEqual({ ok: false, error: "fromName" });
    expect(form({ fromName: "<b>" })).toEqual({ ok: false, error: "fromName" });
  });

  it("private addresses; how the connection is made", () => {
    expect([isPrivateIp("8.8.8.8"), isPrivateIp("172.32.0.1"), isPrivateIp("100.64.0.1"), isPrivateIp("::ffff:127.0.0.1"), isPrivateIp("fd00::1"), isPrivateIp("2a00::1")]).toEqual([false, false, true, true, true, false]);
    expect([isLocalHost("mail.local"), isLocalHost("smtp.gmail.com")]).toEqual([true, false]);
    expect([secureFor("auto", 465), secureFor("auto", 587), secureFor("tls", 587), secureFor("starttls", 465)]).toEqual([true, false, true, false]);
  });

  it("the saved row: complete or nothing; the login only with a password", () => {
    const row = { smtpHost: "h.example.com", smtpPort: 465, smtpSecurity: "auto", smtpUser: "u", smtpFrom: "a@example.com", smtpFromName: null };
    expect(storedConfig(row, "p")).toEqual({ host: "h.example.com", port: 465, secure: true, auth: { user: "u", pass: "p" }, from: { name: "", address: "a@example.com" }, source: "db" });
    expect(storedConfig(row, null)?.auth).toBeNull();
    expect(storedConfig({ ...row, smtpFrom: null }, "p")).toBeNull();
    expect(storedConfig(null, null)).toBeNull();
  });
});
