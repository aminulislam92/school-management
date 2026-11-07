import { describe, expect, it } from "vitest";
import { looksMisencoded, parseCsv, toCsv } from "./csv";

describe("csv", () => {
  it("reads what Excel writes: BOM, CRLF, quotes, commas and line breaks inside quotes", () => {
    const text = '﻿code,name\r\n101,"বাংলা, প্রথম"\r\n102,"He said ""hi""\nthen left"\r\n\r\n';
    expect(parseCsv(text)).toEqual([["code", "name"], ["101", "বাংলা, প্রথম"], ["102", 'He said "hi"\nthen left']]);
  });
  it("blank lines and a missing last newline", () => {
    expect(parseCsv("a,b\n\n,\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("writes what it reads", () => {
    const rows = [["code", "name"], ["1", 'a, "b"']];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
    expect(toCsv(rows).startsWith("﻿")).toBe(true);
  });
  it("an ANSI file shows up as replacement characters", () => {
    expect(looksMisencoded("কোড")).toBe(false);
    expect(looksMisencoded("��")).toBe(true);
  });
});
