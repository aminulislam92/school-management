// npm test — the ZKTeco machines' language (T23.2): times in Dhaka time, the punch lines, our
// hello, commands and their results, the machine's counts. Real models differ a little: what we
// don't know is skipped or kept as a number, never an error.
import { describe, expect, it } from "vitest";
import { cleanSerial, commandsReply, faceCountOf, helloReply, lineCount, machineTime, methodOfVerify, parseAttLog, parseCommandResults, parseInfo } from "./adms";

describe("the machines' language (T23.2)", () => {
  it("a machine's time is Dhaka time; impossible dates are not times", () => {
    expect(machineTime("2026-12-11 08:03:15")?.toISOString()).toBe("2026-12-11T02:03:15.000Z");
    expect(machineTime("2026-12-11 00:10:00")?.toISOString()).toBe("2026-12-10T18:10:00.000Z");
    expect(machineTime("2026-02-31 08:00:00")).toBeNull();
    expect(machineTime("yesterday")).toBeNull();
  });

  it("punch lines: PIN, time, state, verify; bad lines skipped; the way of punching", () => {
    const body = "20001\t2026-12-11 07:52:10\t0\t15\t0\t0\n10002\t2026-12-11 07:58:00\t0\t1\r\nbad line\n20001\tnot a time\t0\t1\n20003\t2026-12-11 08:20:00\t1\t99\n\n";
    const p = parseAttLog(body);
    expect(p.map((x) => [x.pin, x.at.toISOString(), x.state, x.verify, x.method])).toEqual([
      ["20001", "2026-12-11T01:52:10.000Z", 0, 15, "FACE"],
      ["10002", "2026-12-11T01:58:00.000Z", 0, 1, "FINGER"],
      ["20003", "2026-12-11T02:20:00.000Z", 1, 99, null],
    ]);
    expect(lineCount(body)).toBe(5);
    expect([methodOfVerify(25), methodOfVerify(4), methodOfVerify(0)]).toEqual(["PALM", "CARD", "PASSWORD"]);
  });

  it("our hello: the serial, the stamps, Dhaka's time zone, real-time punches", () => {
    const r = helloReply("CQZ7230", { att: "12345", op: "0" }).split("\n");
    expect(r[0]).toBe("GET OPTION FROM: CQZ7230");
    expect(r).toContain("ATTLOGStamp=12345");
    expect(r).toContain("OPERLOGStamp=0");
    expect(r).toContain("TimeZone=6");
    expect(r).toContain("Realtime=1");
  });

  it("commands out, results in", () => {
    expect(commandsReply([])).toBe("OK");
    expect(commandsReply([{ id: 3, command: "DATA UPDATE USERINFO PIN=1\tName=A" }, { id: 4, command: "INFO" }])).toBe("C:3:DATA UPDATE USERINFO PIN=1\tName=A\nC:4:INFO");
    expect(parseCommandResults("ID=3&Return=0&CMD=DATA\nID=4&Return=-1002&CMD=INFO\ngarbage")).toEqual([{ id: 3, ret: 0 }, { id: 4, ret: -1002 }]);
  });

  it("the machine's counts and serial", () => {
    expect(parseInfo("Ver 8.0.4.2,150,98,2031,192.168.1.201,10,7,12,40,111")).toEqual({ info: "Ver 8.0.4.2,150,98,2031,192.168.1.201,10,7,12,40,111", userCount: 150, fpCount: 98 });
    expect(parseInfo(null)).toBeNull();
    expect(faceCountOf("~DeviceName=SpeedFace,MAC=00:17,FaceCount=42,UserCount=150")).toBe(42);
    expect(faceCountOf("nothing")).toBeNull();
    expect(cleanSerial(" cqz-7230 49 ")).toBe("CQZ723049");
  });
});
