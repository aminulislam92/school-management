// The "important links" columns beside a school's public pages (rules: side-links.ts): reading them
// for the site and the settings page, and saving the school's lists (audited, in readable words).
import "server-only";
import { cache } from "react";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { isDefaultSide, sideList, type SideItem, type SideSide } from "./side-links";

/** On or off, both lists (the default where the school hasn't set its own), and the school's board. Read once a request (the side columns and the phone menu both ask). */
export const sideColumns = cache(async (schoolId: number) => {
  const [site, school] = await Promise.all([
    forSchool(schoolId).schoolWebsite.findFirst({ select: { sideLinks: true, sideLeft: true, sideRight: true } }),
    db.school.findUnique({ where: { id: schoolId }, select: { board: true } }),
  ]);
  return {
    on: site?.sideLinks ?? true,
    left: sideList(site?.sideLeft ?? null, "left"),
    right: sideList(site?.sideRight ?? null, "right"),
    leftOwn: site?.sideLeft != null, // the school has arranged it (else it follows the default)
    rightOwn: site?.sideRight != null,
    board: school?.board ?? null,
  };
});

export type SideLinksInput = { on: boolean; left: SideItem[]; right: SideItem[] };

/** A list for the audit log: "notices, results, ভর্তি ফরম (/notices/12)" — "default" for the default one. */
const words = (items: SideItem[], side: SideSide) =>
  isDefaultSide(items, side) ? "default" : items.map((i) => ("key" in i ? i.key : `${i.label} (${i.url})`)).join(", ") || "—";

/** Saves both columns; a list equal to the default is stored as null, so it follows the default later. */
export async function saveSideLinks(sdb: SchoolDb, schoolId: number, input: SideLinksInput, actorId: number) {
  const site = await sdb.schoolWebsite.findFirst({ select: { sideLinks: true, sideLeft: true, sideRight: true } });
  const now = { on: site?.sideLinks ?? true, left: sideList(site?.sideLeft ?? null, "left"), right: sideList(site?.sideRight ?? null, "right") };
  const store = (items: SideItem[], side: SideSide) => (isDefaultSide(items, side) ? Prisma.DbNull : (items as Prisma.InputJsonValue));
  const data = { sideLinks: input.on, sideLeft: store(input.left, "left"), sideRight: store(input.right, "right") };
  await sdb.$transaction(async (tx) => {
    if (site) await tx.schoolWebsite.updateMany({ data });
    else await tx.schoolWebsite.create({ data: { schoolId, ...data } });
    await audit(tx, {
      schoolId, userId: actorId, action: "UPDATE", entity: "SchoolWebsite", entityId: schoolId,
      before: { sideLinks: now.on, sideLeft: words(now.left, "left"), sideRight: words(now.right, "right") },
      after: { sideLinks: input.on, sideLeft: words(input.left, "left"), sideRight: words(input.right, "right") },
    });
  });
}
