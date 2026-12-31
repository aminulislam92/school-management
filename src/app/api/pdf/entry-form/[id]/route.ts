// GET /api/pdf/entry-form/12 — the class's entry form on paper (T28); ?kind=poster — the poster with
// the QR code of its link. Whoever may admit students.
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getCurrentSchool } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { forSchool } from "@/server/db/school-db";
import { qrSvg } from "@/server/pdf/barcode";
import { htmlToPdf, PdfEngineError, pdfFontCss } from "@/server/pdf/engine";
import { entryPaperHtml, entryPosterHtml } from "@/server/pdf/templates/entry-form";
import { offerFor } from "@/server/services/electives";
import { fileDataUri } from "@/server/storage/data-uri";
import { GENDERS, RELATIONS, RELIGIONS } from "@/server/students/admission-schema";
import { formById } from "@/server/students/entries";
import { entryChoices } from "@/server/students/entry-choices";
import { siteAddress } from "@/server/students/school-address";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
const FIELDS = ["sectionId", "roll", "groupId", "nameBn", "nameEn", "dateOfBirth", "gender", "religion", "fatherName", "motherName", "fatherNameEn", "motherNameEn", "guardianRelation", "guardianName", "guardianLabel", "phone", "birthRegNo", "bloodGroup", "fatherNid", "motherNid", "fatherOccupation", "motherOccupation"] as const;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const school = await getCurrentSchool();
  if (!school) return plain("Not found", 404);
  const user = await getCurrentUser(); // also checks the user belongs to this school and it's ACTIVE
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "student.write")) return plain("Forbidden", 403);
  const id = Number((await params).id);
  const sdb = forSchool(school.id);
  const form = Number.isInteger(id) && id > 0 ? await formById(sdb, id) : null;
  if (!form) return plain("Not found", 404);

  const poster = new URL(request.url).searchParams.get("kind") === "poster";
  const [t, to, ta, tf, format, bn, s, choices] = await Promise.all([
    getTranslations("entryOffice.pdf"), getTranslations("studentEntry"), getTranslations("apply"), getTranslations("admissionForm"), getFormatter(), getLocale().then((l) => l === "bn"),
    sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, addressLine: true, upazila: true, district: true, logoUrl: true } }),
    entryChoices(sdb, form),
  ]);
  const common = {
    bn, fontCss: await pdfFontCss(), cls: bn ? form.class.nameBn : form.class.nameEn, session: form.session.name,
    school: { nameBn: s.nameBn, nameEn: s.nameEn, address: [s.addressLine, s.upazila, s.district].filter(Boolean).join(", "), logo: await fileDataUri(s.logoUrl) },
  };
  const url = `${await siteAddress()}/f/${form.code}`;
  // every elective of the class, in any group, once
  const groups = choices.needs.group ? choices.groups.map((g) => g.id) : [null];
  const subjects = new Map(groups.flatMap((g) => offerFor(choices.subjects.electives, choices.subjects.rules, form.classId, g)?.offered ?? []).map((e) => [e.id, `${e.code} ${bn ? e.nameBn : e.nameEn}`]));
  const doc = poster
    ? entryPosterHtml({
        ...common, qr: qrSvg(url), url: url.replace(/^https?:\/\//, ""), number: (n) => format.number(n),
        lastDay: form.closesOn ? t("lastDay", { day: format.dateTime(form.closesOn, { dateStyle: "long", timeZone: "UTC" }) }) : null,
        text: { posterTitle: t("posterTitle"), posterText: t("posterText"), step1: t("step1"), step2: t("step2"), step3: t("step3"), ready: t("ready") },
      })
    : entryPaperHtml({
        ...common, needs: choices.needs,
        text: { title: t("title"), class: t("class"), session: t("session"), photo: t("photo"), fillNote: t("fillNote"), optional: t("optional"), tick: t("tick"), subjects: t("subjects"), guardianSign: t("guardianSign"), officeSign: t("officeSign"), present: t("present"), permanent: t("permanent"), dateHint: t("dateHint") },
        parts: { class: to("classPart"), child: to("childPart"), parents: to("parentsPart"), more: to("morePart") },
        fields: Object.fromEntries(FIELDS.map((k) => [k, to(`fields.${k}`)])),
        place: Object.fromEntries(["village", "postOffice", "postCode", "union", "upazila", "district"].map((k) => [k, ta(`place.${k}`)])),
        choices: {
          sections: choices.sections.map((x) => x.label), groups: choices.groups.map((g) => g.name), subjects: [...subjects.values()],
          genders: GENDERS.map((g) => tf(`genders.${g}`)), religions: RELIGIONS.map((r) => tf(`religions.${r}`)),
          guardians: RELATIONS.map((r) => (r === "OTHER" ? ta("parent.someoneElse") : tf(`relations.${r}`))),
        },
      });
  try {
    const pdf = await htmlToPdf(doc);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${poster ? "poster" : "details-form"}-class-${form.class.order}.pdf"`,
        "Content-Length": String(pdf.length), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof PdfEngineError) return plain(`${t("noEngine")}\n\n${e.message}`, 503);
    throw e;
  }
}
