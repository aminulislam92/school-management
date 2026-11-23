// Demo profiles for a test school's teachers and staff (T11.6, `npm run demo:staff`): the PDS
// filled in — parents, birth date, blood group, addresses, emergency contact, job (first joining,
// MPO and NTRCA for teachers, a main subject), exams passed (SSC, HSC, a degree, B.Ed for
// teachers), a training or two, the bank's name and branch (never an account number) — and, if
// the school has few, some made-up teachers and staff to fill the website's teachers page.
// Only people whose profile is still empty are touched (run it again: nothing changes); nobody
// real (names from ./names). Takes the plain Prisma client and the school (a development script
// and its test), so no "server-only" here. The same seed gives the same people.
import type { BloodGroup, Gender, PrismaClient, Religion } from "@prisma/client";
import { dateOnly, ymdOf } from "@/lib/dates";
import { retirementOn } from "@/server/services/staff-service";
import { random } from "./import-demo";
import { HINDU, MUSLIM, PLACES } from "./names";

type R = ReturnType<typeof random>;
type Person = { id: number; nameBn: string | null; nameEn: string; category: "TEACHER" | "STAFF"; joiningDate: Date | null };

const BLOOD: readonly (readonly [BloodGroup, number])[] = [["B_POS", 32], ["O_POS", 30], ["A_POS", 25], ["AB_POS", 7], ["O_NEG", 2], ["A_NEG", 2], ["B_NEG", 1], ["AB_NEG", 1]];
const FEMALE = /(বেগম|খাতুন|আক্তার|সুলতানা|জাহান|রানী|নাসরিন|রহিমা|সালমা|ফাতেমা|শাহানা|BEGUM|KHATUN|AKTER|SULTANA|JAHAN|RANI)/i;
const HINDU_FAMILY = new RegExp(`(${HINDU.family.map(([bn, en]) => `${bn}|${en}`).join("|")})$`, "i");
const DEGREES = [
  ["স্নাতক (সম্মান)", ["গণিত", "পদার্থবিজ্ঞান", "রসায়ন", "বাংলা", "ইংরেজি", "ইতিহাস", "হিসাববিজ্ঞান", "উদ্ভিদবিজ্ঞান", "ইসলামের ইতিহাস"]],
  ["স্নাতক (পাস)", ["বিএসসি", "বিএ", "বিএসএস", "বিকম"]],
] as const;
const COLLEGES = ["সরকারি আশেক মাহমুদ কলেজ, জামালপুর", "আনন্দ মোহন কলেজ, ময়মনসিংহ", "সরকারি জাহেদা সফির মহিলা কলেজ", "নাসিরাবাদ কলেজ, ময়মনসিংহ", "জাতীয় বিশ্ববিদ্যালয়"];
const SCHOOLS = ["জামালপুর জিলা স্কুল", "সরিষাবাড়ী পাইলট উচ্চ বিদ্যালয়", "নান্দিনা মহারানী হেমন্ত কুমারী উচ্চ বিদ্যালয়", "দিগপাইত উচ্চ বিদ্যালয়", "মেলান্দহ সরকারি উচ্চ বিদ্যালয়"];
const TRAININGS = [
  ["সৃজনশীল প্রশ্ন প্রণয়ন ও উত্তরপত্র মূল্যায়ন", "মাধ্যমিক ও উচ্চশিক্ষা অধিদপ্তর (মাউশি)", 3],
  ["নতুন শিক্ষাক্রম বিস্তরণ প্রশিক্ষণ", "জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (এনসিটিবি)", 5],
  ["আইসিটি ও মাল্টিমিডিয়া ক্লাসরুম", "এটুআই, আইসিটি বিভাগ", 6],
  ["বিষয়ভিত্তিক প্রশিক্ষণ", "টিচার্স ট্রেনিং কলেজ, ময়মনসিংহ", 14],
  ["সিপিডি-১", "নায়েম", 12],
] as const;
const STAFF_TRAININGS = [["অফিস ব্যবস্থাপনা ও নথি সংরক্ষণ", "উপজেলা মাধ্যমিক শিক্ষা অফিস", 3], ["কম্পিউটার ও ইন্টারনেট", "যুব উন্নয়ন অধিদপ্তর", 30]] as const;
const BANKS = [["সোনালী ব্যাংক পিএলসি", "জামালপুর কর্পোরেট শাখা", "200390513"], ["অগ্রণী ব্যাংক পিএলসি", "জামালপুর শাখা", "010390387"], ["জনতা ব্যাংক পিএলসি", "জামালপুর শাখা", "135390434"]] as const;
/** Made-up people added when the school has few (no login, no phone that could be anyone's: 0130000xxxx). */
const EXTRA_TEACHERS: readonly [bn: string, en: string, designation: string][] = [
  ["মোঃ আনোয়ার হোসেন", "Md. Anwar Hossain", "সহকারী প্রধান শিক্ষক"],
  ["নাসরিন সুলতানা", "Nasrin Sultana", "সিনিয়র শিক্ষক"],
  ["মোঃ শফিকুল ইসলাম", "Md. Shafiqul Islam", "সহকারী শিক্ষক"],
  ["শাহানা বেগম", "Shahana Begum", "সহকারী শিক্ষক"],
  ["প্রদীপ কুমার সরকার", "Prodip Kumar Sarkar", "সহকারী শিক্ষক"],
  ["মোছাঃ ফারহানা আক্তার", "Mst. Farhana Akter", "সহকারী শিক্ষক"],
  ["মোঃ মিজানুর রহমান", "Md. Mizanur Rahman", "সহকারী শিক্ষক (আইসিটি)"],
];
const EXTRA_STAFF: readonly [bn: string, en: string, designation: string][] = [
  ["মোঃ আব্দুল মালেক", "Md. Abdul Malek", "অফিস সহায়ক"],
  ["মোঃ জলিল মিয়া", "Md. Jalil Mia", "নৈশ প্রহরী"],
];

const addYears = (ymd: string, n: number) => `${Number(ymd.slice(0, 4)) + n}${ymd.slice(4)}`;
const ymd = (r: R, year: number) => `${year}-${String(r.int(1, 12)).padStart(2, "0")}-${String(r.int(1, 28)).padStart(2, "0")}`;
const words = (p: Person) => `${p.nameBn ?? ""} ${p.nameEn}`;

/** One person's profile, made up (pure: the seed and the person decide it). */
export function demoProfile(r: R, p: Person, today: string, subjects: number[]) {
  const teacher = p.category === "TEACHER";
  const gender: Gender = FEMALE.test(words(p)) ? "FEMALE" : "MALE";
  const religion: Religion = HINDU_FAMILY.test((p.nameEn ?? "").trim()) || HINDU_FAMILY.test((p.nameBn ?? "").trim()) ? "HINDU" : "ISLAM";
  const names = religion === "HINDU" ? HINDU : MUSLIM;
  const thisYear = Number(today.slice(0, 4));
  const joining = p.joiningDate ? ymdOf(p.joiningDate) : ymd(r, thisYear - r.int(1, 20));
  // they started work at 23–30 and joined this school at the same time or later
  const firstJoining = r.chance(0.6) ? joining : ymd(r, Math.max(Number(joining.slice(0, 4)) - r.int(1, 6), 1985));
  const birthYear = Math.min(Number(firstJoining.slice(0, 4)) - r.int(23, 30), thisYear - 24);
  const dob = ymd(r, birthYear);
  const place = r.pick(PLACES);
  const home = `গ্রাম: ${place.village}, ডাকঘর: ${place.office} - ${place.code}, উপজেলা: ${place.upazila}, জামালপুর`;
  const [father] = r.pick(names.father);
  const [mother] = r.pick(names.mother);
  const married = birthYear < thisYear - 27;
  const [degree, majors] = r.pick(DEGREES);
  const educations = [
    { exam: "SSC", institution: r.pick(SCHOOLS), subject: teacher ? r.pick(["বিজ্ঞান", "মানবিক", "ব্যবসায় শিক্ষা"]) : "মানবিক", year: birthYear + 16, resultKind: "DIVISION" as const, result: String(r.weighted([[1, 6], [2, 3], [3, 1]])), outOf: null },
    ...(teacher || r.chance(0.5)
      ? [{ exam: "HSC", institution: r.pick(COLLEGES), subject: r.pick(["বিজ্ঞান", "মানবিক", "ব্যবসায় শিক্ষা"]), year: birthYear + 18, resultKind: "DIVISION" as const, result: String(r.weighted([[1, 5], [2, 4], [3, 1]])), outOf: null }]
      : []),
    ...(teacher
      ? [
          { exam: degree, institution: r.pick(COLLEGES), subject: r.pick(majors), year: birthYear + 22, resultKind: "CLASS" as const, result: String(r.weighted([[1, 2], [2, 7], [3, 1]])), outOf: null },
          ...(r.chance(0.7) ? [{ exam: "B.Ed", institution: "টিচার্স ট্রেনিং কলেজ, ময়মনসিংহ", subject: null, year: birthYear + r.int(24, 28), resultKind: "CGPA" as const, result: (3 + r.int(0, 90) / 100).toFixed(2), outOf: 4 }] : []),
        ]
      : []),
  ].filter((e) => e.year <= thisYear - 1);
  const trainingList: readonly (readonly [string, string, number])[] = teacher ? TRAININGS : STAFF_TRAININGS;
  const trainings = [...new Set(Array.from({ length: teacher ? r.int(1, 3) : r.int(0, 1) }, () => r.pick(trainingList)))].map(([title, organizer, days]) => {
    const from = ymd(r, r.int(Number(firstJoining.slice(0, 4)), thisYear - 1));
    return { title, organizer, days, fromDate: dateOnly(from), toDate: dateOnly(from) };
  });
  const mpo = teacher && Number(firstJoining.slice(0, 4)) < thisYear - 2 && r.chance(0.75);
  const firstYear = Number(firstJoining.slice(0, 4));
  const mpoAt = addYears(firstJoining, r.int(1, 3));
  const ntrca = teacher && firstYear >= 2007;
  const [bankName, bankBranch, bankRouting] = r.pick(BANKS);
  const emergency = r.pick(names.other);
  return {
    data: {
      fatherName: father, motherName: mother, dateOfBirth: dateOnly(dob), gender, religion, bloodGroup: r.weighted(BLOOD), maritalStatus: married ? ("MARRIED" as const) : ("SINGLE" as const),
      presentAddress: home, permanentAddress: home,
      emergencyName: emergency[0], emergencyRelation: married ? (gender === "FEMALE" ? "স্বামী" : "স্ত্রী") : emergency[1], emergencyPhone: `0130000${String(r.int(1000, 9999))}`,
      employmentType: teacher ? r.weighted([["PERMANENT", 8], ["TEMPORARY", 1], ["GUEST", 1]] as const) : ("PERMANENT" as const),
      firstJoiningDate: dateOnly(firstJoining),
      mainSubjectId: teacher && subjects.length ? r.pick(subjects) : null,
      mpo, mpoDate: mpo ? dateOnly(mpoAt <= today ? mpoAt : firstJoining) : null,
      ntrcaRegNo: ntrca ? `${r.int(10, 99)}${String(r.int(1000000, 9999999))}` : null, ntrcaYear: ntrca ? Math.max(2005, firstYear - r.int(0, 2)) : null,
      bankName, bankBranch, bankRouting, bankAccountName: p.nameEn.toUpperCase(),
    },
    educations,
    trainings,
    retirement: retirementOn(dob),
  };
}

/** Fill the empty profiles of a school (and add made-up people if it has few). */
export async function fillStaffDemo(db: PrismaClient, schoolId: number, opts: { seed?: number; today: string; atLeast?: { teachers: number; staff: number } }) {
  const r = random(opts.seed ?? 2026);
  const want = opts.atLeast ?? { teachers: 8, staff: 3 };
  const count = (category: "TEACHER" | "STAFF") => db.staff.count({ where: { schoolId, isActive: true, category } });
  let added = 0;
  for (const [category, list, n] of [["TEACHER", EXTRA_TEACHERS, want.teachers], ["STAFF", EXTRA_STAFF, want.staff]] as const) {
    const have = await count(category);
    for (const [bn, en, designation] of list.slice(0, Math.max(0, n - have))) {
      const phone = `0130000${String(1000 + added + (category === "STAFF" ? 50 : 0)).slice(-4)}`;
      if (await db.staff.findFirst({ where: { schoolId, OR: [{ phone }, { nameEn: en }] }, select: { id: true } })) continue;
      await db.staff.create({ data: { schoolId, nameBn: bn, nameEn: en, designation, phone, category, joiningDate: dateOnly(ymd(r, Number(opts.today.slice(0, 4)) - r.int(1, 18))), onWebsite: true } });
      added++;
    }
  }
  const subjects = (await db.subject.findMany({ where: { schoolId, isActive: true, paperOfId: null, religion: null }, select: { id: true }, orderBy: { id: "asc" } })).map((s) => s.id);
  // only the empty ones: no birth date, no exams passed (a profile someone typed is never overwritten)
  const people = await db.staff.findMany({ where: { schoolId, isActive: true, dateOfBirth: null, educations: { none: {} } }, orderBy: { id: "asc" }, select: { id: true, nameBn: true, nameEn: true, category: true, joiningDate: true } });
  for (const p of people) {
    const d = demoProfile(r, p, opts.today, subjects);
    await db.staff.update({
      where: { id: p.id },
      data: {
        ...d.data,
        educations: { create: d.educations.map((e) => ({ schoolId, ...e })) },
        trainings: { create: d.trainings.map((t) => ({ schoolId, ...t })) },
      },
    });
  }
  return { added, filled: people.length };
}
