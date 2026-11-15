// npm run demo:clear -- --school demo          (shows what would go; nothing is changed)
// npm run demo:clear -- --school demo --yes    (removes it)
//
// Development only: empties one test school of its students and everything that hangs on them
// (see src/server/demo/clear-students.ts), keeping the school's setup, so the demo lists
// (npm run demo:csv) can be imported again. Refuses a database that isn't on this computer.
import { PrismaClient } from "@prisma/client";
import { clearStudents, countStudentData } from "../src/server/demo/clear-students";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";
const yes = process.argv.includes("--yes");

const url = process.env.DATABASE_URL ?? "";
const host = (() => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
})();
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
  console.error(`Refused: only a database on this computer (DATABASE_URL host is "${host || "?"}"). This tool deletes data.`);
  process.exit(1);
}

const db = new PrismaClient();
const LABEL: Record<string, string> = {
  students: "শিক্ষার্থী", enrollments: "ভর্তি (এনরোলমেন্ট)", guardians: "অভিভাবক", attendance: "হাজিরা", marks: "নম্বর", results: "ফলাফল",
  invoices: "ফি-র বিল", payments: "পেমেন্ট / রসিদ", applications: "অনলাইন আবেদন", candidates: "অনিয়মিত পরীক্ষার্থী", logins: "শিক্ষার্থী ও অভিভাবকের লগইন",
};

async function main() {
  const school = await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true } });
  if (!school) throw new Error(`No school with the code "${code}"`);
  const counts = yes ? await clearStudents(db, school.id) : await countStudentData(db, school.id);
  console.log(`${school.nameBn} (${code}) — ${yes ? "মুছে ফেলা হয়েছে" : "মুছবে (এখনো কিছু মোছা হয়নি)"}:`);
  for (const [k, n] of Object.entries(counts)) console.log(`  ${LABEL[k] ?? k}: ${n}`);
  if (!yes) console.log("\nসত্যি মুছতে শেষে --yes দিন:  npm run demo:clear -- --school " + code + " --yes");
  else console.log("\nStudent ID আর রসিদ নম্বর আবার ০০০১ থেকে শুরু হবে। নতুন ডেমো ফাইল: npm run demo:csv -- --school " + code);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
