// The certificate register as Excel (or PDF) (T13.8): the same filters as /admin/certificates —
// kind, year, issued/cancelled, a number or name — newest first. Whose (name), what, when, by
// whom, prints, and a cancelled one's date and reason. Nothing else from the certificate.
import "server-only";
import type { Role } from "@prisma/client";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { toDhakaYmd } from "@/lib/dates";
import { parseRegisterParams } from "@/server/certificates/certificate-schema";
import { allCertificates } from "@/server/certificates/register";
import type { SchoolDb } from "@/server/db/school-db";
import type { XlsxInput } from "./xlsx";

type Params = Record<string, string | string[] | undefined>;
/** "2026-11-06 14:05" (Dhaka): sorts right in Excel, the same in both languages. */
const stamp = (d: Date) => `${toDhakaYmd(d)} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dhaka" })}`;

export async function certificatesWorkbook(sdb: SchoolDb, school: { id: number; nameBn: string; nameEn: string }, _user: { id: number; roles: readonly Role[] }, params: Params, now = new Date()) {
  const t = await getTranslations("certificateRegister");
  const tk = await getTranslations("certificates.kinds");
  const te = await getTranslations("exportFiles");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const f = parseRegisterParams(params);
  const { rows, more } = await allCertificates(sdb, f);
  const by = (u: (typeof rows)[number]["issuedBy"]) => (u ? (bn ? u.staff?.nameBn || u.staff?.nameEn : u.staff?.nameEn) || u.email || u.phone || "" : "");
  const filters = [f.kind ? tk(f.kind) : null, f.year ? String(f.year) : null, f.status ? t(`statuses.${f.status}`) : null, f.q || null].filter(Boolean).join(" · ");
  const table: XlsxInput = {
    sheetName: t("title"),
    title: `${bn ? school.nameBn : school.nameEn} — ${t("title")}`,
    subtitle: [filters, te("count", { n: rows.length }), more ? te("more", { n: rows.length }) : "", te("made", { when: format.dateTime(now, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }) })].filter(Boolean),
    columns: [
      { header: t("cols.number"), width: 16, kind: "text" },
      { header: t("cols.kind"), width: 20 },
      { header: t("cols.name"), width: 26 },
      { header: t("cols.issued"), width: 17, kind: "text" },
      { header: t("cols.by"), width: 20 },
      { header: t("cols.prints"), width: 8, kind: "number" },
      { header: t("cols.status"), width: 10 },
      { header: t("cols.cancelled"), width: 17, kind: "text" },
      { header: t("cols.reason"), width: 30 },
    ],
    rows: rows.map((c) => [
      c.number, tk(c.kind), c.name, stamp(c.issuedAt), by(c.issuedBy), c.printCount, t(`statuses.${c.status}`),
      c.cancelledAt ? stamp(c.cancelledAt) : null, c.cancelReason,
    ]),
  };
  return { table, fileName: `certificates-${toDhakaYmd(now)}` };
}
