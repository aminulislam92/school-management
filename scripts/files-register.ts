// npm run files:register                    — every school
// npm run files:register -- --school demo   — one school (its code)
//
// T18.1: puts the files stored before the file register existed on it (their size from the
// storage); with the local storage also the leftovers no row points at. Safe to run again.
// src/server/files/backfill.ts
import { PrismaClient } from "@prisma/client";
import { backfillRegister } from "../src/server/files/backfill";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const db = new PrismaClient();

async function main() {
  const code = arg("school");
  const school = code ? await db.school.findUnique({ where: { code }, select: { id: true } }) : null;
  if (code && !school) throw new Error(`No school with the code "${code}"`);
  const r = await backfillRegister({ schoolId: school?.id });
  console.log(`${r.schools}টি স্কুল: তালিকায় যোগ হলো ${r.added}টি ব্যবহৃত ফাইল${r.listed ? ` ও ${r.leftovers}টি অব্যবহৃত` : ""}${r.missing ? `; ${r.missing}টি ফাইল স্টোরেজে পাওয়া যায়নি` : ""}।`);
  if (!r.listed) console.log("  S3: অব্যবহৃত ফাইল খোঁজা হয়নি (শুধু ব্যবহৃতগুলো)।");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
