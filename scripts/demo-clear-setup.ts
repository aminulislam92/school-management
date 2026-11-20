// npm run demo:clear-setup -- --school demo --staff --subjects          (shows what would go; nothing is changed)
// npm run demo:clear-setup -- --school demo --staff --subjects --yes    (removes it)
//
// Development only: empties one test school of its staff (all but the admins) and/or its subjects
// (with the exams, marks and results built on them), to set them up again from the start
// (see src/server/demo/clear-setup.ts). Refuses a database that isn't on this computer.
import { PrismaClient } from "@prisma/client";
import { clearSetup, countSetupData } from "../src/server/demo/clear-setup";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";
const yes = process.argv.includes("--yes");
const what = { staff: process.argv.includes("--staff"), subjects: process.argv.includes("--subjects") };
if (!what.staff && !what.subjects) {
  console.error("কী মুছবেন বলুন: --staff, --subjects, বা দুটোই");
  process.exit(1);
}

const host = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname;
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
  staff: "শিক্ষক ও স্টাফ", staffLogins: "তাদের লগইন", staffKept: "থাকবে (অ্যাডমিন)",
  subjects: "বিষয়", classSubjects: "শ্রেণির বিষয়", exams: "পরীক্ষা", marks: "নম্বর", results: "ফলাফল",
};

async function main() {
  const school = await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true } });
  if (!school) throw new Error(`No school with the code "${code}"`);
  const counts = yes ? await clearSetup(db, school.id, what) : await countSetupData(db, school.id, what);
  console.log(`${school.nameBn} (${code}) — ${yes ? "মুছে ফেলা হয়েছে" : "মুছবে (এখনো কিছু মোছা হয়নি)"}:`);
  for (const [k, n] of Object.entries(counts)) console.log(`  ${LABEL[k] ?? k}: ${n}`);
  if (!yes) console.log(`\nসত্যি মুছতে শেষে --yes দিন:  npm run demo:clear-setup -- --school ${code}${what.staff ? " --staff" : ""}${what.subjects ? " --subjects" : ""} --yes`);
  else console.log("\nডেমো শিক্ষকদের লগইন আবার চাইলে: npm run db:seed (যা নেই শুধু সেটাই বানায়)। বিষয় আবার: demo-data/subjects/README.md");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
