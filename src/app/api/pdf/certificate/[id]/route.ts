// GET /api/pdf/certificate/12 — a certificate from the register as A4 (T13.3: the transfer
// certificate; T13.4–T13.6 the others), with the QR that checks it (/verify/<code>). Every print is counted and logged;
// the second and later say "duplicate", a cancelled one "cancelled". certificate.print, and the
// plan's certificates module. Another school's certificate is simply not found.
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { getCurrentSchool } from "@/lib/tenant";
import { featureRefusal, getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import type { CustomTexts } from "@/server/certificates/certificate-text";
import { getCertificate, recordPrint } from "@/server/certificates/register";
import { forSchool } from "@/server/db/school-db";
import { qrSvg } from "@/server/pdf/barcode";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { type AttestationData, certificateHtml, type StaffCertificateData, type TcData, type TestimonialData } from "@/server/pdf/templates/certificate";
import { fileDataUri } from "@/server/storage/data-uri";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "certificate.print")) return plain("Forbidden", 403);
  const off = await featureRefusal(user, "certificates");
  if (off) return off;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return plain("Not found", 404);

  const sdb = forSchool(school.id);
  const c = await getCertificate(sdb, school.id, id);
  if (!c) return plain("Not found", 404);
  const t = await getTranslations("certificatePdf");
  const printed = (await recordPrint(sdb, school.id, id, user.id))!;

  const s = await sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, eiin: true, phone: true, addressLine: true, upazila: true, district: true, logoUrl: true, signatureUrl: true } });
  const [logo, signature, letterhead] = await Promise.all([
    fileDataUri(s.logoUrl), fileDataUri(s.signatureUrl),
    sdb.certificateLetterhead.findFirst({ select: { noteBn: true, noteEn: true, signerBn: true, signerEn: true } }), // T13.7
  ]);
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const verifyUrl = `${proto}://${host}/verify/${c.code}`;
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  try {
    const pdf = await htmlToPdf(
      certificateHtml({
        ...(c.kind === "TC"
          ? { kind: "TC" as const, data: c.data as unknown as TcData }
          : c.kind === "TESTIMONIAL"
            ? { kind: "TESTIMONIAL" as const, data: c.data as unknown as TestimonialData }
            : c.kind === "STAFF_EXPERIENCE" || c.kind === "STAFF_SERVICE"
              ? { kind: c.kind, data: c.data as unknown as StaffCertificateData }
              : { kind: c.kind, data: c.data as unknown as AttestationData }),
        number: c.number,
        custom: (c.data as { customText?: CustomTexts }).customText ?? null, // the wording it was given with
        issuedAt: toDhakaYmd(c.issuedAt),
        school: { nameBn: s.nameBn, nameEn: s.nameEn, eiin: s.eiin, phone: s.phone, address: [s.addressLine, s.upazila, s.district].filter(Boolean).join(", "), logo, signature,
          note: (bn ? letterhead?.noteBn : letterhead?.noteEn || letterhead?.noteBn) ?? null, signer: (bn ? letterhead?.signerBn : letterhead?.signerEn || letterhead?.signerBn) ?? null },
        qrSvg: qrSvg(verifyUrl),
        verifyUrl,
        duplicate: printed.duplicate,
        cancelled: printed.cancelled,
        bn,
        fontCss: await pdfFontCss(),
        t: (key, values) => t(key, values),
        date: (ymd) => format.dateTime(dateOnly(ymd), { dateStyle: "long", timeZone: "UTC" }),
        number_: (n) => format.number(n, { useGrouping: false }),
        gpa: (g) => format.number(Number(g), { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      }),
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${c.number.replace(/\//g, "-")}.pdf"`,
        "Content-Length": String(pdf.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof PdfEngineError) return plain(`${t("noEngine")}\n\n${e.message}`, 503);
    throw e;
  }
}
