// Development / demo school only: made-up notices through the real rules (saveNotice, setPublished,
// setAttachment) — published over the last two weeks (so some carry the website's "new" sign and
// some don't), for everyone (most also on the website's notice board and headline strip), for
// staff, for families, for one class; one with a PDF (the annual exam's timetable; made with the
// PDF engine, left out where this server can't make PDFs); one draft. Publishing tells the staff
// and families in their bell, as a real notice does. A notice whose title is already there is not
// made again, so running it again adds nothing.
import { addDays, dhakaDayStart } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { saveNotice, setAttachment, setPublished } from "@/server/notices/notices";
import type { NoticeInput } from "@/server/notices/notice-schema";
import { htmlToPdf, pdfFontCss } from "@/server/pdf/engine";

type Demo = { title: string; body: string; audience: NoticeInput["audience"]; website?: boolean; daysAgo: number | null; firstClass?: boolean; pdf?: boolean };

const NOTICES: Demo[] = [
  { title: "শীতকালীন ছুটির নোটিশ", daysAgo: 1, audience: "ALL", website: true,
    body: "এতদ্বারা সকল শিক্ষার্থী, অভিভাবক ও শিক্ষক-কর্মচারীদের জানানো যাচ্ছে যে, আগামী ২০ ডিসেম্বর থেকে ৩১ ডিসেম্বর পর্যন্ত বিদ্যালয় শীতকালীন ছুটি উপলক্ষে বন্ধ থাকবে।\n\nনতুন শিক্ষাবর্ষের ক্লাস ১ জানুয়ারি থেকে যথারীতি শুরু হবে।" },
  { title: "বার্ষিক পরীক্ষার সময়সূচি প্রকাশ", daysAgo: 3, audience: "ALL", website: true, pdf: true,
    body: "বার্ষিক পরীক্ষার সময়সূচি প্রকাশিত হয়েছে। বিস্তারিত সংযুক্ত PDF-এ দেখুন। পরীক্ষা শুরুর ৩০ মিনিট আগে প্রবেশপত্রসহ পরীক্ষার হলে উপস্থিত থাকতে হবে।" },
  { title: "অভিভাবক সমাবেশ", daysAgo: 2, audience: "STUDENTS_GUARDIANS",
    body: "আগামী শনিবার সকাল ১০টায় বিদ্যালয় মিলনায়তনে অভিভাবক সমাবেশ অনুষ্ঠিত হবে। সন্তানের পড়াশোনা ও উপস্থিতি নিয়ে আলোচনায় সকল অভিভাবককে উপস্থিত থাকার অনুরোধ করা হলো।" },
  { title: "শিক্ষক-কর্মচারী সভা", daysAgo: 0, audience: "STAFF",
    body: "আজ ছুটির পর বেলা ২টায় প্রধান শিক্ষকের কক্ষে সকল শিক্ষক-কর্মচারীর সভা। আলোচ্য: বার্ষিক পরীক্ষার দায়িত্ব বণ্টন ও ফলাফল প্রস্তুতি।" },
  { title: "বিজ্ঞান মেলায় অংশগ্রহণ", daysAgo: 4, audience: "CLASS", firstClass: true,
    body: "বিজ্ঞান মেলায় অংশ নিতে আগ্রহী শিক্ষার্থীরা আগামী বৃহস্পতিবারের মধ্যে শ্রেণিশিক্ষকের কাছে প্রকল্পের নাম জমা দাও।" },
  { title: "মহান বিজয় দিবস উদযাপন", daysAgo: 8, audience: "ALL", website: true,
    body: "১৬ ডিসেম্বর মহান বিজয় দিবস উপলক্ষে সকাল ৮টায় জাতীয় পতাকা উত্তোলন, শহীদদের প্রতি শ্রদ্ধা নিবেদন ও আলোচনা সভা অনুষ্ঠিত হবে। সকলকে যথাসময়ে উপস্থিত থাকার অনুরোধ করা হলো।" },
  { title: "নতুন শিক্ষাবর্ষে ভর্তি বিজ্ঞপ্তি", daysAgo: 12, audience: "ALL", website: true,
    body: "নতুন শিক্ষাবর্ষে ষষ্ঠ থেকে নবম শ্রেণিতে সীমিত আসনে ভর্তি চলছে। আবেদন অনলাইনে বা বিদ্যালয় অফিসে করা যাবে। বিস্তারিত জানতে অফিসে যোগাযোগ করুন।" },
  { title: "বার্ষিক ক্রীড়া প্রতিযোগিতা", daysAgo: null, audience: "ALL", website: true,
    body: "বার্ষিক ক্রীড়া প্রতিযোগিতার তারিখ ও ইভেন্টের তালিকা শিগগির জানানো হবে। (খসড়া)" },
];

/** A one-page timetable for the exam notice, or null where this server can't make PDFs. */
async function examPdf(schoolName: string): Promise<Buffer | null> {
  const rows = [["১ম দিন", "বাংলা"], ["২য় দিন", "ইংরেজি"], ["৩য় দিন", "গণিত"], ["৪র্থ দিন", "বিজ্ঞান"], ["৫ম দিন", "বাংলাদেশ ও বিশ্বপরিচয়"], ["৬ষ্ঠ দিন", "ধর্ম ও নৈতিক শিক্ষা"]];
  const html = `<!doctype html><html lang="bn"><head><meta charset="utf-8"><style>${await pdfFontCss()}
@page { size: A4; margin: 18mm; } body { font-family: "Hind Siliguri", sans-serif; font-size: 12pt; }
h1 { text-align: center; font-size: 18pt; color: #1e3a8a; margin: 0; } h2 { text-align: center; font-size: 13pt; margin: 2mm 0 8mm; }
table { width: 100%; border-collapse: collapse; } td, th { border: 1px solid #999; padding: 3mm; } th { background: #e8edf8; }
p { margin-top: 8mm; color: #444; }</style></head><body>
<h1>${schoolName}</h1><h2>বার্ষিক পরীক্ষার সময়সূচি</h2>
<table><tr><th>দিন</th><th>বিষয়</th><th>সময়</th></tr>${rows.map(([d, s]) => `<tr><td>${d}</td><td>${s}</td><td>সকাল ১০টা – দুপুর ১টা</td></tr>`).join("")}</table>
<p>প্রবেশপত্র ছাড়া কাউকে পরীক্ষার হলে প্রবেশ করতে দেওয়া হবে না। (ডেমো)</p></body></html>`;
  try {
    return await htmlToPdf(html, { credit: null });
  } catch {
    return null; // no PDF engine here (e.g. the tools image): the notice goes without its PDF
  }
}

export async function fillNoticesDemo(schoolId: number, now: Date) {
  const sdb = forSchool(schoolId);
  const out = { notices: 0, published: 0, onWebsite: 0, withPdf: 0, skipped: 0 };
  const admin = await sdb.user.findFirst({ where: { isActive: true, roles: { some: { role: "ADMIN" } } }, orderBy: { id: "asc" }, select: { id: true } });
  if (!admin) throw new Error("The school has no admin login.");
  const [school, firstClass, had] = await Promise.all([
    sdb.school.findFirstOrThrow({ select: { nameBn: true } }),
    sdb.schoolClass.findFirst({ where: { isActive: true, sections: { some: { isActive: true } } }, orderBy: { order: "asc" }, select: { id: true } }),
    sdb.notice.findMany({ select: { title: true } }),
  ]);
  const titles = new Set(had.map((n) => n.title));
  const today = new Date(now.getTime() + 6 * 3_600_000).toISOString().slice(0, 10);

  for (const d of NOTICES) {
    if (titles.has(d.title) || (d.firstClass && !firstClass)) {
      out.skipped++;
      continue;
    }
    const input: NoticeInput = { title: d.title, body: d.body, audience: d.audience, classId: d.firstClass ? firstClass!.id : null, sectionId: null, onWebsite: !!d.website && d.audience === "ALL" };
    const r = await saveNotice(sdb, schoolId, null, input, admin.id);
    if (!r.ok) throw new Error(`${d.title}: ${JSON.stringify(r.errors)}`);
    out.notices++;
    if (d.pdf) {
      const pdf = await examPdf(school.nameBn);
      if (pdf && (await setAttachment(sdb, schoolId, r.id, pdf, admin.id)).ok) out.withPdf++;
    }
    if (d.daysAgo !== null) {
      // published that day at 10:00 Dhaka (today: an hour ago, never in the future)
      const at = d.daysAgo === 0 ? new Date(now.getTime() - 3_600_000) : new Date(dhakaDayStart(addDays(today, -d.daysAgo)).getTime() + 10 * 3_600_000);
      await setPublished(sdb, schoolId, r.id, true, admin.id, at);
      out.published++;
      if (input.onWebsite) out.onWebsite++;
    }
  }
  return out;
}
