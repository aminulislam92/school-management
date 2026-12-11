// npm run demo:certificates -- --school demo
//
// Development only (T13.8): a few certificates in a test school's register — studying and
// character certificates for students studying now, service and experience certificates for
// staff (run `npm run demo:staff` first for joining dates), one cancelled — through the usual
// services (src/server/demo/certificate-demo.ts). A school that has any certificate is left
// alone. Live server: only with --live, into a demo school (T22.1).
import { db } from "../src/lib/db";
import { forSchool } from "../src/server/db/school-db";
import { fillCertificateDemo } from "../src/server/demo/certificate-demo";
import { demoSchool } from "./demo-target";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

async function main() {
  const school = await demoSchool(db, code);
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
