// npm run demo:files -- --school demo
//
// Development only (T18.6): made-up files for a test school — photos for some students and staff
// (drawn placeholders, stored as WebP), two unused leftover pictures and one photo in the trash
// (src/server/demo/files-demo.ts), so the file manager has something to show. Running it again
// adds nothing. Refuses a database that isn't on this computer. Students come first (demo:csv),
// staff too (demo:staff). The files go to the storage in .env (STORAGE_DRIVER / STORAGE_DIR).
import { PrismaClient } from "@prisma/client";
import { fillFilesDemo } from "../src/server/demo/files-demo";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

const host = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
  console.error(`Refused: only a database on this computer (DATABASE_URL host is "${host || "?"}"). This tool writes made-up files.`);
  process.exit(1);
}

const db = new PrismaClient();

async function main() {
  const school = await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true } });
  if (!school) throw new Error(`No school with the code "${code}" (the subdomain, e.g. demo)`);
  const r = await fillFilesDemo(school.id);
  console.log(`${school.nameBn}: ${r.studentPhotos} জন শিক্ষার্থী ও ${r.staffPhotos} জন স্টাফের ছবি, ${r.unused}টি অব্যবহৃত ফাইল, ${r.trashed}টি ফাইল ট্র্যাশে যোগ হয়েছে।`);
  if (r.studentPhotos + r.staffPhotos + r.unused + r.trashed === 0) console.log("  কিছু যোগ হয়নি: আগেই চালানো হয়েছে।");
  else if (r.studentPhotos === 0 && r.staffPhotos === 0) console.log("  ছবি যোগ হয়নি: শিক্ষার্থী বা স্টাফ নেই, অথবা সবার ছবি আছে (আগে demo:csv, demo:staff চালান)।");
  console.log("দেখতে: http://demo.localhost:3000/admin/files — ট্র্যাশ: /admin/files/trash — সুপার অ্যাডমিন: /super/storage");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
