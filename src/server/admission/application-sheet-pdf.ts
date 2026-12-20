// The online application's printed form as a PDF response, in the reader's language: the same
// file for the parent (their copy's link) and the office (the application's page).
import "server-only";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { dateOnly, dhakaWhen } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { code128Svg } from "@/server/pdf/barcode";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { applicationSheetHtml } from "@/server/pdf/templates/application-sheet";
import { applicationBarcodeText } from "./admission-schema";
import { applicationSheetData } from "./application-sheet";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function applicationSheetResponse(sdb: SchoolDb, where: { id: number } | { token: string }): Promise<Response> {
  const data = await applicationSheetData(sdb, where);
  if (!data) return plain("Not found", 404);
  const t = await getTranslations("applicationSheet");
  const ta = await getTranslations("apply");
  const tf = await getTranslations("admissionForm");
  const format = await getFormatter();
  const bn = (await getLocale()) === "bn";
  const taka = format.number(Number(data.fee.amount), { style: "currency", currency: "BDT", maximumFractionDigits: 2 });
  const feeText = data.fee.free
    ? t("feeFree")
    : data.fee.paid
      ? t("feePaid", { amount: taka, method: ta(`pay.methods.${data.fee.paid.method}`) })
      : data.fee.waiting
        ? t("feeWaiting", { amount: taka, method: ta(`pay.methods.${data.fee.waiting.method}`) })
        : t("feeDue", { amount: taka });
  const L = (k: string) => t(k);
  try {
    const pdf = await htmlToPdf(
      applicationSheetHtml({
        data,
        bn,
        fontCss: await pdfFontCss(),
        number: (n) => format.number(n, { useGrouping: false }),
        date: (ymd) => format.dateTime(dateOnly(ymd), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
        when: (d) => format.dateTime(d, { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dhaka" }),
        feeText,
        // the application number as a barcode: the office scans the parent's printed form into the
        // applications search box (a USB scanner types it) to open that application
        barcodeSvg: code128Svg(applicationBarcodeText(data.a.appNo), { heightMm: 10, maxWidthMm: 48 })?.svg ?? null,
        gender: (g) => tf(`genders.${g}`),
        religion: (r) => tf(`religions.${r}`),
        relation: (r) => tf(`relations.${r}`),
        board: (b) => ta(`boards.${b}`),
        labels: {
          title: L("title"), session: L("session"), eiin: L("eiin"), phone: L("phone"), appNo: L("appNo"), class: L("class"), group: L("group"), appliedOn: L("appliedOn"),
          examRoll: L("examRoll"), fee: L("fee"), photo: L("photo"), childPart: L("childPart"), subjects: L("subjects"), fourthSubject: L("fourthSubject"), nameBn: L("nameBn"), nameEn: L("nameEn"), dateOfBirth: L("dateOfBirth"),
          birthRegNo: L("birthRegNo"), gender: L("gender"), religion: L("religion"), prevSchool: L("prevSchool"), sscPart: L("sscPart"), sscBoardYear: L("sscBoardYear"),
          sscRollReg: L("sscRollReg"), sscGpa: L("sscGpa"), parentsPart: L("parentsPart"), father: L("father"), mother: L("mother"), name: L("name"),
          nameInEnglish: L("nameInEnglish"), mobile: L("mobile"), nid: L("nid"), occupation: L("occupation"), dead: L("dead"), guardianPart: L("guardianPart"),
          guardian: L("guardian"), relation: L("relation"), addressPart: L("addressPart"), present: L("present"), permanent: L("permanent"), same: L("same"),
          declaration: L("declaration"), guardianSign: L("guardianSign"), officeSign: L("officeSign"), keep: L("keep"),
          printed: t("printed", { when: dhakaWhen(new Date(), bn) }),
        },
      }),
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        // a download with the number in its name: the parent keeps it with the child's papers
        "Content-Disposition": `attachment; filename="application-${data.a.appNo}.pdf"`,
        "Content-Length": String(pdf.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (e) {
    if (e instanceof PdfEngineError) return plain(`${t("noEngine")}\n\n${e.message}`, 503);
    throw e;
  }
}
