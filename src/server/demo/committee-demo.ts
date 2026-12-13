// Demo data: a secondary school's managing committee (9 members, in the usual order) for a demo
// school's website, through the real rules (addMember: audited, at most 30). The headmaster and the
// two teacher representatives take the names of the school's own staff when it has them (the
// staff demo), else made-up ones. Phone numbers are made up (017000001xx); only the president's
// shows on the website, and two members' addresses (the "show" switches in use). No photos: the
// card shows the first letter. A school that already has members is left alone (nothing is added,
// so members typed in by hand are never touched).
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { addMember } from "@/server/school/committee";
import type { MemberInput } from "@/server/school/committee-schema";

export async function fillCommitteeDemo(schoolId: number, adminId: number) {
  const sdb = forSchool(schoolId);
  if ((await sdb.committeeMember.count()) > 0) return { members: 0, skipped: true };
  const [school, head, teachers] = await Promise.all([
    db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { district: true, upazila: true } }),
    sdb.staff.findFirst({ where: { isActive: true, designation: { contains: "প্রধান শিক্ষক" } }, orderBy: { id: "asc" }, select: { nameBn: true, nameEn: true } }),
    sdb.staff.findMany({ where: { isActive: true, category: "TEACHER", NOT: { designation: { contains: "প্রধান" } } }, orderBy: { id: "asc" }, take: 2, select: { nameBn: true, nameEn: true } }),
  ]);
  const place = [school.upazila, school.district].filter(Boolean).join(", ");
  const at = (village: string) => (place ? `গ্রাম: ${village}, ${place}` : `গ্রাম: ${village}`);
  const nameOf = (p: { nameBn: string | null; nameEn: string } | undefined, fallback: string) => (p ? p.nameBn || p.nameEn : fallback);
  const phone = (n: number) => `017000001${String(n).padStart(2, "0")}`;
  const m = (x: Partial<MemberInput> & Pick<MemberInput, "name" | "post">, n: number): MemberInput => ({
    phone: phone(n), showPhone: false, qualification: null, occupation: null, presentAddress: null, permanentAddress: null, showAddress: false, ...x,
  });

  const list: MemberInput[] = [
    m({ name: "মোঃ আবদুল কাদের", post: "সভাপতি", showPhone: true, qualification: "স্নাতক (বি.কম)", occupation: "ব্যবসা", presentAddress: at("পূর্বপাড়া"), permanentAddress: at("পূর্বপাড়া"), showAddress: true }, 1),
    m({ name: "আলহাজ্ব নুরুল ইসলাম", post: "সহ-সভাপতি", qualification: "এইচএসসি", occupation: "কৃষি" }, 2),
    m({ name: nameOf(head ?? undefined, "মোঃ জাহাঙ্গীর আলম"), post: "সদস্য সচিব (প্রধান শিক্ষক)", qualification: "এম.এ, বি.এড", occupation: "শিক্ষকতা" }, 3),
    m({ name: "মোঃ শফিকুল ইসলাম", post: "অভিভাবক সদস্য", qualification: "এসএসসি", occupation: "ব্যবসা" }, 4),
    m({ name: "আব্দুর রশিদ মিয়া", post: "অভিভাবক সদস্য", qualification: "স্নাতক", occupation: "চাকরি (বেসরকারি)" }, 5),
    m({ name: "মোছাঃ রোকেয়া বেগম", post: "সংরক্ষিত মহিলা অভিভাবক সদস্য", qualification: "এইচএসসি", occupation: "গৃহিণী", presentAddress: at("মধ্যপাড়া"), permanentAddress: at("মধ্যপাড়া"), showAddress: true }, 6),
    m({ name: nameOf(teachers[0], "মোঃ কামরুল হাসান"), post: "শিক্ষক প্রতিনিধি", qualification: "বি.এসসি, বি.এড", occupation: "শিক্ষকতা" }, 7),
    m({ name: nameOf(teachers[1], "নাসরিন সুলতানা"), post: "শিক্ষক প্রতিনিধি", qualification: "এম.এ, বি.এড", occupation: "শিক্ষকতা" }, 8),
    m({ name: "ডাঃ মাহমুদুল হাসান", post: "দাতা সদস্য", qualification: "এমবিবিএস", occupation: "চিকিৎসা" }, 9),
  ];
  let members = 0;
  for (const x of list) {
    const r = await addMember(sdb, schoolId, x, adminId);
    if (!r.ok) break; // 30 already (can't happen: the school had none)
    members++;
  }
  return { members, skipped: false };
}
