// Made-up students for a demo school (T22.3), through the real student import: the same demo lists
// `npm run demo:csv` writes (src/server/demo/import-demo.ts), only the good ones (not _errors/ or
// _all/), one file per section, each into its class's current session (college classes: the
// college session). Only into a school with no students yet, so running it again adds nothing.
// Needs the sections (and the subjects the electives ask for) set up first.
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { readImportFile, runImport } from "@/server/students/import";
import { loadDemoSetup } from "./demo-setup";
import { demoCsv, demoImportFiles } from "./import-demo";

export type StudentsDemoResult = { students: number; failed: number; files: number; skipped: "already" | "noSections" | null };

export async function fillStudentsDemo(schoolId: number, actorId: number, perSection = 10): Promise<StudentsDemoResult> {
  if (await db.student.count({ where: { schoolId } })) return { students: 0, failed: 0, files: 0, skipped: "already" };
  const setup = await loadDemoSetup(db, schoolId);
  if (!setup) throw new Error("No current session: choose one in academic setup first.");
  if (!setup.sections.length) return { students: 0, failed: 0, files: 0, skipped: "noSections" };
  const [classes, sessions] = await Promise.all([
    db.schoolClass.findMany({ where: { schoolId }, select: { order: true, level: true } }),
    db.academicSession.findMany({ where: { schoolId, isCurrent: true }, select: { id: true, type: true } }),
  ]);
  const sessionFor = (order: number) => {
    const level = classes.find((c) => c.order === order)?.level;
    return sessions.find((s) => s.type === (level === "HIGHER_SECONDARY" ? "COLLEGE" : "SCHOOL"))?.id ?? sessions[0]?.id;
  };
  const sdb = forSchool(schoolId);
  const out: StudentsDemoResult = { students: 0, failed: 0, files: 0, skipped: null };
  for (const f of demoImportFiles(setup, { perSection }).filter((x) => !x.path.startsWith("_"))) {
    const sessionId = sessionFor(Number(f.path.split("-")[0]));
    if (!sessionId) continue;
    const file = await readImportFile(f.path, new TextEncoder().encode(demoCsv(f)).buffer as ArrayBuffer);
    if (!file.ok) {
      out.failed += f.rows.length;
      continue;
    }
    const r = await runImport(sdb, schoolId, sessionId, file.rows, actorId);
    out.files++;
    if (r.ok) {
      out.students += r.created.length;
      out.failed += r.failed.length;
    } else {
      // a list the school's setup doesn't take (a subject missing): the rows with a problem
      out.failed += r.check.rows.filter((x) => x.problems.length).length || f.rows.length;
    }
  }
  return out;
}
