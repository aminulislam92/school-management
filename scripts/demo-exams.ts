// npm run demo:exams -- --school demo        (after npm run demo:results; README to demo-data/exams/demo)
//
// Development only: the routine of the two demo exams — dates, the usual sitting, Play–KG's own
// sitting, a demo holiday, mistakes on purpose in the half-yearly exam for the warnings — to test
// the exam routine, the admit cards and the guardian portal (src/server/demo/exams-fill.ts).
// Run again: dates and sittings set afresh; marks untouched. Live server: only with --live, into a demo school (T22.1).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { db } from "../src/lib/db";
import { toDhakaYmd } from "../src/lib/dates";
import { forSchool } from "../src/server/db/school-db";
import { examsReadme, fillExamsDemo } from "../src/server/demo/exams-fill";
import { demoSchool } from "./demo-target";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";
const out = path.resolve(arg("out") || path.join("demo-data", "exams", code));

async function main() {
  const school = await demoSchool(db, code);
  const admin = await db.user.findFirst({ where: { schoolId: school.id, isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("The school has no admin user");
  const d = await fillExamsDemo(forSchool(school.id), school.id, admin.id, toDhakaYmd(new Date()));
  if (!d.sessions.length) throw new Error("No demo exams yet — run npm run demo:results first");
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, "README.md"), examsReadme(school.nameBn, d));
  for (const s of d.sessions) for (const e of s.exams) console.log(`${s.name} · ${e.name}: ${e.start} → ${e.end}, ${e.classes} classes, ${e.papers} papers  /admin/exams/${e.id}/routine`);
  console.log(`→ ${path.join(out, "README.md")}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
