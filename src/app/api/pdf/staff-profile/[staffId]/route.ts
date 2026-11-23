// GET /api/pdf/staff-profile/5 — a teacher's or staff member's Personal Data Sheet (PDS, T11.4) as A4.
// The office (staff.manage) prints anyone's; a staff member their own. Logged as PRINT.
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { audit } from "@/server/audit";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { pdsHtml } from "@/server/pdf/templates/pds";
import { pdsData } from "@/server/staff/pds";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ staffId: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  const staffId = Number((await params).staffId);
  if (!Number.isInteger(staffId) || staffId <= 0) return plain("Not found", 404);
  const sdb = forSchool(school.id); // another school's staff is simply not found
  if (!can(user.roles, "staff.manage")) {
    const own = await sdb.staff.findFirst({ where: { id: staffId, userId: user.id }, select: { id: true } });
    if (!own) return plain("Forbidden", 403);
  }
  await connection(); // today's age and service
  const data = await pdsData(sdb, staffId);
  if (!data) return plain("Not found", 404);
  await audit(sdb, { schoolId: school.id, userId: user.id, action: "PRINT", entity: "StaffPds", entityId: staffId, after: { staff: data.p.nameEn } });

  const tp = await getTranslations("staffProfile");
  const tpds = await getTranslations("staffPds");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  // the sheet's own words first, then the profile's (field names, kinds)
  const t = (key: string, values?: Record<string, string | number>) => (tpds.has(key) ? tpds(key, values) : tp(key, values));
  try {
    const pdf = await htmlToPdf(
      pdsHtml({
        data,
        bn,
        fontCss: await pdfFontCss(),
        t,
        number: (n) => format.number(n, { useGrouping: false }),
        date: (ymd) => (ymd ? format.dateTime(new Date(`${ymd}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" }) : null),
        printed: format.dateTime(new Date(), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }),
      }),
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="pds-${staffId}.pdf"`,
        "Content-Length": String(pdf.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    // No browser on this server: say so plainly instead of a blank error page.
    if (e instanceof PdfEngineError) return plain(`${tpds("noEngine")}\n\n${e.message}`, 503);
    throw e;
  }
}
