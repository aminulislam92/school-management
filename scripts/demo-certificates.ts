// npm run demo:certificates -- --school demo
//
// Development only (T13.8): a few certificates in a test school's register — studying and
// character certificates for students studying now, service and experience certificates for
// staff (run `npm run demo:staff` first for joining dates), one cancelled — through the usual
// services (src/server/demo/certificate-demo.ts). A school that has any certificate is left
// alone. Refuses a database that isn't on this computer.
import { db } from "../src/lib/db";
import { forSchool } from "../src/server/db/school-db";
import { fillCertificateDemo } from "../src/server/demo/certificate-demo";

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
  console.error(`Refused: only a database on this computer (DATABASE_URL host is "${host || "?"}"). This tool writes made-up certificates.`);
  process.exit(1);
}

async function main() {
  const school = await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true } });
  if (!school) throw new Error(`No school with the code "${code}" (the subdomain, e.g. demo)`);
  const admin = await db.user.findFirst({ where: { schoolId: school.id, isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("This school has no active admin to give the certificates as.");
  const r = await fillCertificateDemo(forSchool(school.id), school.id, admin.id);
  if (r.skipped) console.log(`${school.nameBn}: already has certificates — nothing added.`);
  else console.log(`${school.nameBn}: ${r.added} certificates given (one cancelled).`);
  console.log("দেখতে: http://demo.localhost:3000/admin/certificates");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
