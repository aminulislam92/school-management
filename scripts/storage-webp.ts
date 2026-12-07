// npm run storage:webp                     — count: how many older pictures, how much would be saved
// npm run storage:webp -- --apply          — convert them all to WebP (T18.0)
// npm run storage:webp -- --apply --school demo   — only one school (its code)
//
// Pictures stored before T18.0 (.jpg / .png) become WebP the same way new uploads are; the rows
// move to the new file, then the old file goes. Safe to stop and run again. Take a backup of the
// files (and the database) first on a live server. src/server/storage/webp-convert.ts
import { PrismaClient } from "@prisma/client";
import { convertToWebp } from "../src/server/storage/webp-convert";

const has = (flag: string) => process.argv.includes(`--${flag}`);
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};

const db = new PrismaClient();
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

async function main() {
  const code = arg("school");
  const school = code ? await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true } }) : null;
  if (code && !school) throw new Error(`No school with the code "${code}"`);
  const apply = has("apply");
  const r = await convertToWebp({ apply, schoolId: school?.id, log: (l) => console.log(l) });
  const where = school ? school.nameBn : "সব স্কুল";
  console.log(`${where}: পুরোনো ছবি ${r.found}টি${r.missing ? ` (ফাইল পাওয়া যায়নি ${r.missing}টি)` : ""}${r.failed ? `, ব্যর্থ ${r.failed}টি` : ""}।`);
  console.log(`আকার: ${mb(r.bytesBefore)} → ${mb(r.bytesAfter)}${r.bytesBefore ? ` (${Math.round((1 - r.bytesAfter / r.bytesBefore) * 100)}% কম)` : ""}`);
  console.log(apply ? `WebP করা হয়েছে: ${r.converted}টি।` : "শুধু গোনা হলো। বদলাতে: npm run storage:webp -- --apply");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
