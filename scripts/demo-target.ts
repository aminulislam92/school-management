// The school a demo tool writes into (T22.1). On a database on this computer: any school by its
// code. On the live server: only with --live, and only a school the super admin marked as a demo
// school (/super/schools/<id>, "Demo school"). Otherwise the tool stops before writing anything.
import type { PrismaClient } from "@prisma/client";
import { dbHost, demoRunRefusal } from "../src/server/demo/live-rule";

export async function demoSchool(db: PrismaClient, code: string) {
  const host = dbHost(process.env.DATABASE_URL);
  const school = await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true, isDemo: true } });
  const refusal = demoRunRefusal({ host, production: process.env.NODE_ENV === "production", live: process.argv.includes("--live"), school });
  if (refusal === "noSchool") throw new Error(`No school with the code "${code}" (the subdomain, e.g. demo)`);
  if (refusal === "live") throw new Error(`Refused: the database isn't on this computer (host "${host || "?"}"). On the live server add --live; it works only for a school marked as a demo school by the super admin.`);
  if (refusal === "notDemo") throw new Error(`Refused: "${code}" isn't a demo school. Only a school the super admin marked as a demo school (/super/schools) takes made-up data on the live server.`);
  return school!;
}
