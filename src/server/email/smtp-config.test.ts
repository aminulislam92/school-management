import { describe, expect, it } from "vitest";
import { resetChannels } from "@/server/auth/reset-channels";
import { smtpConfig } from "./smtp-config";

describe("email settings (.env SMTP_*)", () => {
  it("off until a host and a sender are set", () => {
    expect(smtpConfig({})).toBeNull();
    expect(smtpConfig({ SMTP_HOST: "mail.x.com" })).toBeNull();
    expect(smtpConfig({ SMTP_HOST: "mail.x.com", SMTP_FROM: "not-an-email" })).toBeNull();
    expect(smtpConfig({ SMTP_HOST: "mail.x.com", SMTP_PORT: "abc", SMTP_FROM: "a@x.com" })).toBeNull();
  });

  it("port 587 by default; 465 means TLS from the start; the user is the sender when no SMTP_FROM", () => {
    expect(smtpConfig({ SMTP_HOST: "mail.x.com", SMTP_USER: "No-Reply@X.com", SMTP_PASS: "p" })).toEqual({
      host: "mail.x.com", port: 587, secure: false, auth: { user: "No-Reply@X.com", pass: "p" }, from: { name: "", address: "no-reply@x.com" }, source: "env",
    });
    expect(smtpConfig({ SMTP_HOST: "h.x", SMTP_PORT: "465", SMTP_FROM: "a@x.com", SMTP_FROM_NAME: "স্কুল" })).toMatchObject({ port: 465, secure: true, auth: null, from: { name: "স্কুল" } });
    expect(smtpConfig({ SMTP_HOST: "h.x", SMTP_PORT: "465", SMTP_SECURE: "false", SMTP_FROM: "a@x.com" })?.secure).toBe(false);
  });
});

describe("which way a reset code goes", () => {
  const both = { schoolId: 1, email: "a@x.com", phone: "01711111111" };
  it("what was typed first, the other as fallback", () => {
    expect(resetChannels("email", both, true)).toEqual(["email", "sms"]);
    expect(resetChannels("phone", both, true)).toEqual(["sms", "email"]);
    expect(resetChannels("username", both, true)).toEqual(["sms", "email"]);
  });
  it("email only when set up and the account has one; SMS only for a school's user with a phone", () => {
    expect(resetChannels("email", both, false)).toEqual(["sms"]);
    expect(resetChannels("email", { ...both, email: null }, true)).toEqual(["sms"]);
    expect(resetChannels("email", { schoolId: null, email: "s@x.com", phone: "01711111111" }, true)).toEqual(["email"]); // super admin
    expect(resetChannels("phone", { schoolId: 1, email: null, phone: null }, true)).toEqual([]);
  });
});
