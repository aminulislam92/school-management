// npm run demo:csv -- --school demo [--per-section 35] [--seed 2026] [--out demo-data/import/demo]
//
// Writes demo student lists for testing the import (/admin/students/import): one CSV per class,
// section and group of the school, made to pass the import's checks against that school's own
// setup (classes, sections, groups, subjects, rules, the rolls already taken this session), plus
// files wrong on purpose (_errors/) and a README. See src/server/demo/import-demo.ts.
// Reads the database only; nothing is saved. A development tool: never point it at production.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { loadDemoSetup } from "../src/server/demo/demo-setup";
import { demoCsv, demoImportFiles, demoReadme } from "../src/server/demo/import-demo";

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const code = arg("school", "demo");
const perSection = Number(arg("per-section", "35"));
const seed = Number(arg("seed", "2026"));
const out = resolve(arg("out", join("demo-data", "import", code)));
if (!Number.isInteger(perSection) || perSection < 1 || perSection > 300) throw new Error("--per-section: 1 to 300");

const db = new PrismaClient();

async function main() {
  const school = await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true } });
  if (!school) throw new Error(`No school with the code "${code}" (the subdomain, e.g. demo)`);
  const setup = await loadDemoSetup(db, school.id);
  if (!setup) throw new Error("No current session: choose one in academic setup first");
  const files = demoImportFiles(setup, { perSection, seed });
  rmSync(out, { recursive: true, force: true }); // only this generated folder
  for (const f of files) {
    const path = join(out, f.path);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, demoCsv(f), "utf8");
  }
  writeFileSync(join(out, "README.md"), demoReadme(school.nameBn, files, perSection), "utf8");
  const lists = files.filter((f) => !f.path.startsWith("_"));
  console.log(`${school.nameBn}: ${lists.length} files, ${lists.reduce((s, f) => s + f.rows.length, 0)} students, ${files.filter((f) => f.path.startsWith("_errors")).length} error files → ${out}`);
  if (setup.sections.length === 0) console.log("No sections yet: add sections in academic setup, then run again.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
