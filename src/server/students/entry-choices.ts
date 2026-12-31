// T28: what the entry form shows for a class, in the reader's language (the public page and the office's).
import "server-only";
import { getLocale, getTranslations } from "next-intl/server";
import type { SchoolDb } from "@/server/db/school-db";
import { type EntryForm, formChoices } from "./entries";

export async function entryChoices(sdb: SchoolDb, form: EntryForm) {
  const c = await formChoices(sdb, form);
  const tv = await getTranslations("sectionsPage");
  const bn = (await getLocale()) === "bn";
  // the version and the shift only where the class has more than one
  const many = (k: "version" | "shift") => new Set(c.sections.map((s) => s[k])).size > 1;
  const [version, shift] = [many("version"), many("shift")];
  return {
    classId: form.classId, needs: c.needs, subjects: c.subjects,
    sections: c.sections.map((s) => ({ id: s.id, groupId: s.groupId, label: [s.name, version && tv(`versions.${s.version}`), shift && tv(`shifts.${s.shift}`)].filter(Boolean).join(" · ") })),
    groups: c.groups.map((g) => ({ id: g.id, name: bn ? g.nameBn : g.nameEn })),
  };
}
