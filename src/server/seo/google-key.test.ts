import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { defaultProperty, parseProperty, parseServiceAccount, propertyCovers } from "./google-key";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const file = (o: Record<string, unknown>) => JSON.stringify({ type: "service_account", client_email: "sc@demo-1.iam.gserviceaccount.com", private_key: pem, ...o });

describe("parseServiceAccount", () => {
  it("keeps only the email and the private key", () => {
    const r = parseServiceAccount(file({ project_id: "demo-1" }));
    expect(r.ok && r.value.email).toBe("sc@demo-1.iam.gserviceaccount.com");
    expect(r.ok && r.value.privateKey).toContain("BEGIN PRIVATE KEY");
  });
  it("accepts a key whose line breaks were copied as \\n", () => {
    expect(parseServiceAccount(file({ private_key: pem.replace(/\n/g, "\\n") })).ok).toBe(true);
  });
  it("names what is wrong", () => {
    expect(parseServiceAccount("  ")).toEqual({ ok: false, error: "empty" });
    expect(parseServiceAccount("{oops")).toEqual({ ok: false, error: "notJson" });
    expect(parseServiceAccount(JSON.stringify({ type: "authorized_user" }))).toEqual({ ok: false, error: "notServiceAccount" });
    expect(parseServiceAccount(file({ client_email: "me@gmail.com" }))).toEqual({ ok: false, error: "noEmail" });
    expect(parseServiceAccount(file({ private_key: "" }))).toEqual({ ok: false, error: "noKey" });
    expect(parseServiceAccount(file({ private_key: "-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----" }))).toEqual({ ok: false, error: "badKey" });
  });
});

describe("properties", () => {
  it("defaults to the main domain's Domain property", () => {
    expect(defaultProperty("edu.diverceit.com")).toBe("sc-domain:edu.diverceit.com");
    expect(defaultProperty("localhost:3000")).toBe("sc-domain:localhost");
  });
  it("reads both kinds", () => {
    expect(parseProperty(" SC-DOMAIN:Diverceit.com ")).toBe("sc-domain:diverceit.com");
    expect(parseProperty("https://school.edu.bd")).toBe("https://school.edu.bd/");
    expect(parseProperty("diverceit.com")).toBeNull();
    expect(parseProperty("")).toBeNull();
  });
  it("a Domain property covers every subdomain, a prefix only its own address", () => {
    expect(propertyCovers("sc-domain:diverceit.com", "https://snj.edu.diverceit.com/sitemap.xml")).toBe(true);
    expect(propertyCovers("sc-domain:diverceit.com", "https://diverceit.com.evil.com/")).toBe(false);
    expect(propertyCovers("https://school.edu.bd/", "https://school.edu.bd/sitemap.xml")).toBe(true);
    expect(propertyCovers("https://school.edu.bd/", "http://school.edu.bd/sitemap.xml")).toBe(false);
  });
});
