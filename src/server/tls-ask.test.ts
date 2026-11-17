import { describe, expect, it } from "vitest";
import { mayIssueCertificate, type SchoolLookup } from "./tls-ask";

const schools: Record<string, string> = { "code:abc": "ACTIVE", "code:late": "SUSPENDED", "code:gone": "CLOSED", "domain:abcschool.edu.bd": "ACTIVE" };
const find: SchoolLookup = async (where) => {
  const status = schools["code" in where ? `code:${where.code}` : `domain:${where.customDomain}`];
  return status ? { status } : null;
};
const ask = (name: string | null, root = "schoolapp.com.bd") => mayIssueCertificate(name, root, find);

describe("may Caddy get a certificate for this name", () => {
  it("our own domain and its www", async () => {
    expect(await ask("schoolapp.com.bd")).toBe(true);
    expect(await ask("WWW.SchoolApp.com.bd.")).toBe(true);
  });

  it("a school's subdomain while the school isn't closed", async () => {
    expect(await ask("abc.schoolapp.com.bd")).toBe(true);
    expect(await ask("late.schoolapp.com.bd")).toBe(true); // suspended: still shows its notice page
    expect(await ask("gone.schoolapp.com.bd")).toBe(false);
    expect(await ask("nobody.schoolapp.com.bd")).toBe(false);
  });

  it("a school's own domain, with or without www", async () => {
    expect(await ask("abcschool.edu.bd")).toBe(true);
    expect(await ask("www.abcschool.edu.bd")).toBe(true);
    expect(await ask("stranger.com")).toBe(false);
  });

  it("never names that are not schools", async () => {
    for (const name of ["api.schoolapp.com.bd", "a.b.schoolapp.com.bd", "203.0.113.5", "", null, "bad_name.com", "x".repeat(254)]) {
      expect(await ask(name)).toBe(false);
    }
    expect(await ask("abc.localhost", "localhost")).toBe(false); // never on a computer without a domain
  });
});
