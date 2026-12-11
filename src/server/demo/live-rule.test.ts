// npm test — when a demo tool may write (T22.1): anywhere locally; on the live server only with
// --live and only into a demo school.
import { describe, expect, it } from "vitest";
import { dbHost, demoRunRefusal } from "./live-rule";

const demo = { isDemo: true };
const real = { isDemo: false };

describe("demo tools on the live server (T22.1)", () => {
  it("reads the database's host", () => {
    expect(dbHost("mysql://u:p@localhost:3306/x")).toBe("localhost");
    expect(dbHost("mysql://u:p@db:3306/x")).toBe("db");
    expect(dbHost(undefined)).toBe("");
    expect(dbHost("not a url")).toBe("");
  });

  it("locally: any school; no school: refused", () => {
    expect(demoRunRefusal({ host: "localhost", production: false, live: false, school: real })).toBeNull();
    expect(demoRunRefusal({ host: "127.0.0.1", production: false, live: true, school: demo })).toBeNull();
    expect(demoRunRefusal({ host: "localhost", production: false, live: false, school: null })).toBe("noSchool");
  });

  it("live: needs --live, and then only a demo school", () => {
    expect(demoRunRefusal({ host: "db", production: true, live: false, school: demo })).toBe("live");
    expect(demoRunRefusal({ host: "db", production: true, live: true, school: real })).toBe("notDemo");
    expect(demoRunRefusal({ host: "db", production: true, live: true, school: demo })).toBeNull();
    // production on a local host counts as live too
    expect(demoRunRefusal({ host: "localhost", production: true, live: false, school: demo })).toBe("live");
    expect(demoRunRefusal({ host: "", production: false, live: true, school: real })).toBe("notDemo");
  });
});
