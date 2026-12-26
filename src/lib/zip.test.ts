import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { crc32, makeZip } from "./zip";

describe("a ZIP without a package (T2.22)", () => {
  it("the CRC-32 everyone agrees on", () => {
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });
  it("opens with an ordinary unzip tool, Bangla names and all", () => {
    const zip = makeZip([
      { name: "05 - MD RAHIM UDDIN.jpg", data: Buffer.from([0xff, 0xd8, 1, 2, 3]) },
      { name: "ছবি নেই.csv", data: Buffer.from("রোল,নাম\n7,করিম\n") },
    ]);
    const dir = mkdtempSync(path.join(tmpdir(), "zip-"));
    const file = path.join(dir, "t.zip");
    writeFileSync(file, zip);
    // python's zipfile checks the directory and every CRC (testzip)
    const out = execFileSync("python3", ["-c", "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print('|'.join(z.namelist()));print(z.read('ছবি নেই.csv').decode())", file]).toString();
    expect(out).toBe("None\n05 - MD RAHIM UDDIN.jpg|ছবি নেই.csv\nরোল,নাম\n7,করিম\n\n");
    expect(readFileSync(file).subarray(0, 4).toString("hex")).toBe("504b0304");
  });
});
