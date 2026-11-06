import { describe, expect, it } from "vitest";
import { pickChild } from "./pick-child";

const kids = [{ studentId: 5 }, { studentId: 9 }];

describe("which child the portal shows", () => {
  it("the remembered one, if it is the user's own", () => {
    expect(pickChild(kids, "9")).toEqual({ studentId: 9 });
  });
  it("otherwise the first: an edited cookie can't open someone else's child", () => {
    expect(pickChild(kids, "42")).toEqual({ studentId: 5 });
    expect(pickChild(kids, undefined)).toEqual({ studentId: 5 });
    expect(pickChild(kids, "9; DROP TABLE")).toEqual({ studentId: 5 });
  });
  it("no children: nothing", () => {
    expect(pickChild([], "5")).toBeNull();
  });
});
