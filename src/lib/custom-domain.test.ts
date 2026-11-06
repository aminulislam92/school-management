import { describe, expect, it } from "vitest";
import { cnameTarget, parseCustomDomain } from "./custom-domain";

const ROOT = "yourapp.com";

describe("parseCustomDomain", () => {
  it.each([
    ["abcschool.edu.bd", "abcschool.edu.bd"],
    ["  https://www.ABC-School.edu.bd/login?x=1 ", "abc-school.edu.bd"],
    ["portal.abcschool.edu.bd.", "portal.abcschool.edu.bd"],
    ["abcschool.com:443", "abcschool.com"],
    ["স্কুল.বাংলা", "xn--p5b2dq1b6c.xn--54b7fta0cc"],
  ])("%s → %s", (input, domain) => {
    expect(parseCustomDomain(input, ROOT)).toEqual({ ok: true, domain });
  });

  it.each(["", "abcschool", "abc school.com", "-abc.com", "abc-.com", "a..com", "192.168.0.1", "abc.c", "user@abc.com", "abc.123"])("refuses %j", (input) => {
    expect(parseCustomDomain(input, ROOT)).toEqual({ ok: false, error: "format" });
  });

  it("our own domain and its subdomains can't be a school's own domain", () => {
    expect(parseCustomDomain("yourapp.com", ROOT)).toEqual({ ok: false, error: "ours" });
    expect(parseCustomDomain("www.yourapp.com", ROOT)).toEqual({ ok: false, error: "ours" });
    expect(parseCustomDomain("demo.yourapp.com", ROOT)).toEqual({ ok: false, error: "ours" });
    expect(parseCustomDomain("notyourapp.com", ROOT)).toEqual({ ok: true, domain: "notyourapp.com" });
  });
});

describe("cnameTarget", () => {
  it("schools.<root>, or what is set", () => {
    expect(cnameTarget(ROOT)).toBe("schools.yourapp.com");
    expect(cnameTarget(ROOT, " Edge.YourApp.com. ")).toBe("edge.yourapp.com");
  });
});
