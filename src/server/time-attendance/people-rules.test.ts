// npm test — who is who on the machines (T23.3): PINs, names a machine can show, cards, the
// commands, what a machine reports back, the difference to send, a card list.
import { describe, expect, it } from "vitest";
import { cleanCard, deleteCommand, diffUsers, machineName, nextPin, parseMachineRecords, readCardSheet, userCommand } from "./people-rules";

describe("people on the machines (T23.3)", () => {
  it("PINs: staff from 10001, students from 200001, after the last one given", () => {
    expect(nextPin([], "staff")).toBe(10001);
    expect(nextPin([10001, 10007, 200003], "staff")).toBe(10008);
    expect(nextPin([10001], "student")).toBe(200001);
    expect(nextPin([200001, 200002], "student")).toBe(200003);
  });

  it("a name the machine can show; cards", () => {
    expect(machineName("Md. Abdur Rahim Chowdhury Khan")).toBe("Md. Abdur Rahim Chowdhur");
    expect(machineName("José O'Neil")).toBe("Jose O'Neil");
    expect(machineName("রহিম")).toBe("-");
    expect([cleanCard(" 0012-3456 "), cleanCard(""), cleanCard("AB12"), cleanCard("12")]).toEqual(["123456", "", null, null]);
  });

  it("commands, and only the changes go out", () => {
    expect(userCommand({ pin: 200001, name: "Rahim", cardNo: "123456" })).toBe("DATA UPDATE USERINFO PIN=200001\tName=Rahim\tPri=0\tPasswd=\tCard=123456\tGrp=1");
    expect(deleteCommand(10001)).toBe("DATA DELETE USERINFO PIN=10001");
    const sent = [{ pin: 1, name: "A", cardNo: null }, { pin: 2, name: "B", cardNo: "9" }, { pin: 3, name: "C", cardNo: null }];
    const want = [{ pin: 1, name: "A", cardNo: null }, { pin: 2, name: "B", cardNo: "10" }, { pin: 4, name: "D", cardNo: null }];
    expect(diffUsers(want, sent)).toEqual({ put: [{ pin: 2, name: "B", cardNo: "10" }, { pin: 4, name: "D", cardNo: null }], remove: [3] });
  });

  it("what a machine reports: cards, fingers, faces, palms; the rest skipped", () => {
    const body = "USER PIN=200001\tName=Rahim\tPri=0\tPasswd=\tCard=0012345\tGrp=1\nUSER PIN=10001\tName=K\tCard=\nFP PIN=10001\tFID=6\tSize=1340\tValid=1\tTMP=AAA\nFACE PIN=200001\tFID=0\tSIZE=1\tVALID=1\tTMP=B\nBIODATA Pin=10002\tNo=0\tType=8\tTmp=C\nBIODATA Pin=10003\tType=9\nOPLOG 4\t0\t2026-12-11 08:00:00\nUSER PIN=abc\tCard=1\n";
    expect(parseMachineRecords(body)).toEqual([
      { kind: "user", pin: 200001, cardNo: "12345" },
      { kind: "user", pin: 10001, cardNo: null },
      { kind: "bio", pin: 10001, what: "finger" },
      { kind: "bio", pin: 200001, what: "face" },
      { kind: "bio", pin: 10002, what: "palm" },
      { kind: "bio", pin: 10003, what: "face" },
    ]);
  });

  it("a card list: headings found; every bad line named; empty lines skipped", () => {
    const good = [["Title"], ["PIN", "Name", "Card"], ["200001", "Rahim", "12345"], ["", "", ""], ["200002", "Karim", ""]];
    expect(readCardSheet(good)).toEqual({ ok: true, rows: [{ line: 3, pin: 200001, cardNo: "12345" }, { line: 5, pin: 200002, cardNo: null }] });
    expect(readCardSheet([["PIN", "কার্ড"], ["x", "1"], ["2", "AB"], ["3", "555"], ["4", "555"]])).toEqual({ ok: false, error: "lines", lines: [{ line: 2, why: "pin" }, { line: 3, why: "card" }, { line: 5, why: "twice" }] });
    expect(readCardSheet([["Name", "Card"]])).toEqual({ ok: false, error: "columns" });
    expect(readCardSheet([["PIN", "Card"]])).toEqual({ ok: false, error: "empty" });
  });
});

describe("templates between machines (T23.4)", () => {
  it("kept as they came; out again unchanged; broken ones skipped", async () => {
    const { parseTemplates, templateCommand } = await import("./people-rules");
    const body = [
      "FP PIN=10001\tFID=6\tSize=1340\tValid=1\tTMP=TVNTUzIxAAAD",
      "BIODATA Pin=200001\tNo=0\tIndex=0\tValid=1\tDuress=0\tType=9\tMajorVer=58\tMinorVer=12\tFormat=0\tTmp=apQx+/=",
      "BIODATA Pin=200002\tNo=0\tIndex=0\tValid=1\tType=8\tMajorVer=1\tMinorVer=0\tFormat=0\tTmp=palm",
      "FACE PIN=10002\tFID=0\tSIZE=2048\tVALID=1\tTMP=ZmFjZQ",
      "BIODATA Pin=200003\tType=7\tTmp=xx", // a type we don't sync
      "FP PIN=10003\tFID=1\tTMP=", // empty
      "FP PIN=10004\tFID=1\tTMP=<script>", // not a template
      "USER PIN=1\tName=A",
    ].join("\n");
    const t = parseTemplates(body);
    expect(t.map((x) => [x.pin, x.kind, x.what, x.slotKey])).toEqual([
      [10001, "FP", "finger", "fid:6"],
      [200001, "BIODATA", "face", "t9:0:0"],
      [200002, "BIODATA", "palm", "t8:0:0"],
      [10002, "FACE", "face", "fid:0"],
    ]);
    expect(templateCommand(t[0])).toBe("DATA UPDATE FINGERTMP PIN=10001\tFID=6\tSize=1340\tValid=1\tTMP=TVNTUzIxAAAD");
    expect(templateCommand(t[1])).toBe("DATA UPDATE BIODATA Pin=200001\tNo=0\tIndex=0\tValid=1\tDuress=0\tType=9\tMajorVer=58\tMinorVer=12\tFormat=0\tTmp=apQx+/=");
    expect(templateCommand(t[3])).toBe("DATA UPDATE FACE PIN=10002\tFID=0\tSIZE=2048\tVALID=1\tTMP=ZmFjZQ");
  });
});
