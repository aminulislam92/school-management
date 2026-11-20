// GET /api/pdf/admission-seat-plan/5            — the admission test's seat plan of one class (seat)
// GET /api/pdf/admission-seat-plan/5?sheet=attendance — its attendance sheet, a page per room
// The admission office only (T10.7).
import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dhakaWhen } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { audit } from "@/server/audit";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { examSeatPlanData } from "@/server/admission/admission-exam";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { admissionSeatPlanHtml } from "@/server/pdf/templates/admission-seat-plan";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request, { params }: { params: Promise<{ seatId: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "admission.manage")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "admission"); // the school's plan (T6.6)
  if (off) return off;
  const t = await getTranslations("admissionSeatPlan");
  const seatId = Number((await params).seatId);
  if (!Number.isInteger(seatId) || seatId <= 0) return plain("Not found", 404);
  const kind = new URL(request.url).searchParams.get("sheet") === "attendance" ? "attendance" : "plan";
  const sdb = forSchool(school.id); // another school's class simply gives nothing
  const data = await examSeatPlanData(sdb, seatId);
  if (!data) return plain(t("none"), 404);
  await audit(sdb, { schoolId: school.id, userId: user.id, action: "PRINT", entity: "AdmissionSeatPlan", entityId: `seat:${seatId}`, after: { kind, rows: data.rows.length } });

  await connection();
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  try {
    const pdf = await htmlToPdf(
      admissionSeatPlanHtml({
        data,
        kind,
        bn,
        fontCss: await pdfFontCss(),
        number: (n) => format.number(n),
        when: dhakaWhen(data.exam.at, bn),
        printed: format.dateTime(new Date(), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" }),
        labels: {
          plan: t("plan"), attendance: t("attendance"), summary: t("summary"), room: t("room"), seats: t("seats"), rolls: t("rolls"), seat: t("seat"), roll: t("roll"),
          name: t("name"), appNo: t("appNo"), signature: t("signature"), present: t("present"), absent: t("absent"), invigilator: t("invigilator"),
          when: t("when"), where: t("where"), class: t("class"), printed: t("printed"), noSeat: t("noSeat"), short: t("short", { n: data.short }), count: (n) => t("count", { n }),
        },
      }),
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="admission-${kind === "plan" ? "seat-plan" : "attendance"}-${seatId}.pdf"`,
        "Content-Length": String(pdf.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    // No browser on this server: say so plainly instead of a blank error page.
    if (e instanceof PdfEngineError) return plain(`${t("noEngine")}\n\n${e.message}`, 503);
    throw e;
  }
}
