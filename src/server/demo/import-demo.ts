// Demo student lists for testing the import (/admin/students/import): one CSV per class, section
// and group of a school, filled with ordinary-looking made-up students that pass the import's
// own checks — the class's age, a birth registration number of the birth year, a religion the
// class teaches, the group's electives and 4th subject by the class's rule (checkElectives) —
// plus small files that are wrong on purpose, one mistake each, to see the import catch it.
//
// Pure: the school's setup comes in (scripts/demo-import-csv.ts reads it from the database), the
// files go out. The same seed gives the same files.
import type { Religion } from "@prisma/client";
import { checkElectives, ruleFor } from "@/server/services/electives";
import { IMPORT_COLUMNS, type ImportKey } from "@/server/services/student-import";
import { BUDDHIST, CHRISTIAN, HINDU, MUSLIM, PLACES } from "./names";

export type DemoSetup = {
  sessionYear: number; // the year the session starts (admission date = its first day)
  classes: { id: number; nameBn: string; nameEn: string; order: number; hasGroups: boolean }[];
  sections: { id: number; classId: number; name: string; groupId: number | null }[];
  groups: { id: number; nameBn: string; nameEn: string }[];
  electives: { classId: number; groupId: number | null; id: number; code: string; fourthOnly: boolean; needs: number | null }[];
  electiveRules: { classId: number; groupId: number | null; pick: number; fourthRequired: boolean }[];
  /** religions a class has a religion subject for (none listed = the class has no religion subject) */
  religionsByClass: Record<number, Religion[]>;
  /** the first free roll in each section (after the students already there) */
  firstRoll: Record<number, number>;
};

export type DemoFile = { path: string; rows: Partial<Record<ImportKey, string>>[]; about: string; expect?: { line: number; column: ImportKey | null; code: string } };

// ── A seeded random ─────────────────────────────────────────────────────

export function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)];
  const chance = (p: number) => next() < p;
  const weighted = <T>(items: readonly (readonly [T, number])[]): T => {
    const total = items.reduce((s, [, w]) => s + w, 0);
    let r = next() * total;
    for (const [v, w] of items) if ((r -= w) < 0) return v;
    return items[items.length - 1][0];
  };
  return { next, int, pick, chance, weighted };
}
type Rand = ReturnType<typeof random>;

const NAMES = { ISLAM: MUSLIM, HINDU, BUDDHIST, CHRISTIAN, OTHER: MUSLIM } as const;
const RELIGION_WORD: Record<Religion, string> = { ISLAM: "ইসলাম", HINDU: "হিন্দু", BUDDHIST: "বৌদ্ধ", CHRISTIAN: "খ্রিস্টান", OTHER: "অন্যান্য" };
const BLOOD = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

// ── One family, one student ────────────────────────────────────────────

type Family = {
  religion: Religion; family: readonly [string, string]; father: string; fatherEn: string; mother: string; phone: string;
  phoneOf: "পিতা" | "মাতা" | "অন্য"; other: readonly [string, string] | null; address: string;
};

function makeFamily(r: Rand, religion: Religion, phone: string): Family {
  const n = NAMES[religion];
  const family = r.pick(n.family);
  const [fb, fe] = r.pick(n.father);
  const muslim = religion === "ISLAM" || religion === "OTHER";
  const father = muslim ? `মোঃ ${fb}` : `${fb} ${family[0]}`;
  const fatherEn = muslim ? `MD. ${fe}` : `${fe} ${family[1]}`;
  const [mb] = r.pick(n.mother);
  const phoneOf = r.weighted([["পিতা", 80], ["মাতা", 12], ["অন্য", 8]] as const);
  const p = r.pick(PLACES);
  return {
    religion, family, father, fatherEn, mother: mb, phone, phoneOf, other: phoneOf === "অন্য" ? r.pick(n.other) : null,
    address: `গ্রাম: ${p.village}, ডাকঘর: ${p.office}-${p.code}, উপজেলা: ${p.upazila}, জেলা: জামালপুর`,
  };
}

function studentName(r: Rand, f: Family, boy: boolean): [string, string] {
  const n = NAMES[f.religion];
  const [b, e] = r.pick(boy ? n.boy : n.girl);
  const muslim = f.religion === "ISLAM" || f.religion === "OTHER";
  if (boy) return muslim && r.chance(0.6) ? [`মোঃ ${b} ${f.family[0]}`, `MD. ${e} ${f.family[1]}`] : [`${b} ${f.family[0]}`, `${e} ${f.family[1]}`];
  const [gb, ge] = muslim ? r.pick(n.girlFamily) : f.family;
  return [`${b} ${gb}`, `${e} ${ge}`];
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** The school's demo lists: one file per class / section (/ group in a mixed section), then the wrong ones. */
export function demoImportFiles(setup: DemoSetup, opts: { perSection: number; seed?: number; siblings?: number }): DemoFile[] {
  const r = random(opts.seed ?? 2026);
  const files: DemoFile[] = [];
  const families: Family[] = [];
  const usedBrn = new Set<string>();
  let phoneNo = 0;
  const nextPhone = () => `01700${pad(++phoneNo, 6)}`; // one recognisable made-up series (see the README)
  const groupName = (id: number | null) => setup.groups.find((g) => g.id === id) ?? null;

  const brnFor = (dob: string) => {
    for (;;) {
      const brn = `${dob.slice(0, 4)}${r.int(10, 99)}${pad(r.int(0, 99_999_999_999), 11)}`;
      if (!usedBrn.has(brn)) {
        usedBrn.add(brn);
        return brn;
      }
    }
  };

  /** One student's row in a class / section / group, roll given. */
  const row = (cls: DemoSetup["classes"][number], section: DemoSetup["sections"][number], groupId: number | null, roll: number): Partial<Record<ImportKey, string>> => {
    const allowed = setup.religionsByClass[cls.id]?.length ? setup.religionsByClass[cls.id] : (["ISLAM", "HINDU", "BUDDHIST", "CHRISTIAN"] as Religion[]);
    const weights = ([["ISLAM", 85], ["HINDU", 10], ["BUDDHIST", 3], ["CHRISTIAN", 2]] as const).filter(([x]) => allowed.includes(x));
    // a brother or sister of a student already listed: the same parents, mobile and address
    const sibling = families.length > 5 && r.chance(opts.siblings ?? 0.08) ? r.pick(families.filter((f) => weights.some(([x]) => x === f.religion))) : undefined;
    const family = sibling ?? makeFamily(r, weights.length ? r.weighted(weights) : "ISLAM", nextPhone());
    if (!sibling) families.push(family);
    const boy = r.chance(0.52);
    const [nameBn, nameEn] = studentName(r, family, boy);
    const age = cls.order + 2 + r.weighted([[-1, 1], [0, 6], [1, 2]] as const); // the class's usual age, a few a year older or younger
    const dob = `${setup.sessionYear - age}-${pad(r.int(1, 12))}-${pad(r.int(1, 28))}`;

    // the group's electives and 4th subject, by the class's rule
    let electives: string[] = [];
    let fourth = "";
    const offered = setup.electives.filter((e) => e.classId === cls.id && (e.groupId === null || e.groupId === groupId));
    const rule = ruleFor(setup.electiveRules.filter((x) => x.classId === cls.id), groupId);
    if (offered.length && rule) {
      for (let tries = 0; tries < 200; tries++) {
        const pool = [...offered].sort(() => r.next() - 0.5);
        const chosen = pool.slice(0, rule.pick);
        const four = rule.fourthRequired || r.chance(0.5) ? (r.pick(chosen.filter((c) => !c.needs || chosen.some((x) => x.id === c.needs))) ?? null) : null;
        const fourthId = four?.id ?? null;
        if (!checkElectives(chosen.map((c) => c.id), fourthId, offered, rule)) {
          electives = chosen.map((c) => c.code);
          fourth = four?.code ?? "";
          break;
        }
      }
    }
    const g = groupName(groupId);
    return {
      nameBn, nameEn, class: cls.nameBn, section: section.name, roll: String(roll), group: g ? g.nameBn : "", fourth, electives: electives.join(", "),
      dateOfBirth: dob, gender: boy ? "ছেলে" : "মেয়ে", religion: RELIGION_WORD[family.religion], fatherName: family.father, motherName: family.mother,
      phone: family.phone, phoneOf: family.phoneOf, otherGuardian: family.other?.[0] ?? "", otherRelation: family.other?.[1] ?? "",
      birthRegNo: brnFor(dob), bloodGroup: r.chance(0.6) ? r.pick(BLOOD) : "", presentAddress: family.address, permanentAddress: family.address, admissionDate: "",
    };
  };

  const slug = (s: string) => s.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "x";
  const classDir = (c: DemoSetup["classes"][number]) => `${pad(c.order)}-${slug(c.nameEn)}`;
  const byClass = new Map<number, Partial<Record<ImportKey, string>>[]>();

  for (const cls of [...setup.classes].sort((a, b) => a.order - b.order)) {
    for (const section of setup.sections.filter((s) => s.classId === cls.id).sort((a, b) => a.name.localeCompare(b.name))) {
      let roll = setup.firstRoll[section.id] ?? 1;
      // a mixed section of a class with groups: its students split between the groups, a file each
      const groupIds = cls.hasGroups ? (section.groupId !== null ? [section.groupId] : setup.groups.map((g) => g.id)) : [null];
      const share = (i: number) => Math.floor(opts.perSection / groupIds.length) + (i < opts.perSection % groupIds.length ? 1 : 0);
      groupIds.forEach((groupId, i) => {
        const rows = Array.from({ length: share(i) }, () => row(cls, section, groupId, roll++));
        if (!rows.length) return;
        const g = groupName(groupId);
        const name = groupIds.length > 1 && g ? `${slug(section.name)}-${slug(g.nameEn)}` : slug(section.name);
        files.push({ path: `${classDir(cls)}/${name}.csv`, rows, about: `${cls.nameBn} · ${section.name}${g ? ` · ${g.nameBn}` : ""}` });
        byClass.set(cls.id, [...(byClass.get(cls.id) ?? []), ...rows]);
      });
    }
  }
  for (const cls of setup.classes) {
    const rows = byClass.get(cls.id);
    if (rows && rows.length <= 1000) files.push({ path: `_all/${classDir(cls)}.csv`, rows, about: `${cls.nameBn}: সব শাখা একসাথে` });
  }

  // ── Wrong on purpose: three right rows, then one with the mistake (line 5 of the file) ──
  const cls = [...setup.classes].filter((c) => setup.sections.some((s) => s.classId === c.id)).sort((a, b) => (b.hasGroups ? 1 : 0) - (a.hasGroups ? 1 : 0) || a.order - b.order)[0];
  const section = cls && setup.sections.find((s) => s.classId === cls.id);
  if (cls && section) {
    const gid = cls.hasGroups ? (section.groupId ?? setup.groups[0]?.id ?? null) : null;
    let roll = (setup.firstRoll[section.id] ?? 1) + 700; // out of the way of the lists above
    const fresh = () => row(cls, section, gid, roll++);
    const bad = (path: string, about: string, column: ImportKey | null, code: string, change: (good: Partial<Record<ImportKey, string>>, first: Partial<Record<ImportKey, string>>) => Partial<Record<ImportKey, string>>) => {
      const rows = [fresh(), fresh(), fresh()];
      rows.push({ ...fresh(), ...change(rows[rows.length - 1], rows[0]) });
      files.push({ path: `_errors/${path}.csv`, rows, about, expect: { line: 5, column, code } });
    };
    bad("01-roll-twice", "একই শাখায় একই রোল দুবার (সারি ২ আর ৫)", "roll", "rollTwice:2", (_g, first) => ({ roll: first.roll }));
    bad("02-class-unknown", "এমন শ্রেণির নাম যেটা স্কুলে নেই", "class", "classUnknown", () => ({ class: "পঞ্চদশ শ্রেণি", group: "", fourth: "", electives: "" }));
    bad("03-section-unknown", "এমন শাখা যেটা ওই শ্রেণিতে নেই", "section", "sectionUnknown", () => ({ section: "জেড" }));
    bad("04-required-missing", "আবশ্যিক ঘর ফাঁকা (বাংলা নাম)", "nameBn", "required", () => ({ nameBn: "" }));
    bad("05-phone-wrong", "ভুল মোবাইল নম্বর", "phone", "phone", () => ({ phone: "০১২৩৪৫" }));
    bad("06-date-wrong", "ভুল জন্মতারিখ", "dateOfBirth", "date", () => ({ dateOfBirth: "32/13/2010" }));
    bad("07-gender-wrong", "লিঙ্গ বোঝা যায় না", "gender", "gender", () => ({ gender: "জানি না" }));
    bad("08-excel-number", "Excel-এ নষ্ট হওয়া জন্ম নিবন্ধন নম্বর (2.01E+16)", "birthRegNo", "excelNumber", () => ({ birthRegNo: "2.01E+16" }));
    bad("09-other-guardian", "মোবাইল \"অন্য\" অভিভাবকের, কিন্তু তাঁর নাম নেই", "otherGuardian", "required", () => ({ phoneOf: "অন্য", otherGuardian: "", otherRelation: "চাচা" }));
    bad("10-brn-twice", "একই জন্ম নিবন্ধন নম্বর দুবার (সারি ৪ আর ৫)", "birthRegNo", "birthRegTwice:4", (good) => ({ birthRegNo: good.birthRegNo, dateOfBirth: good.dateOfBirth }));
    if (cls.hasGroups) {
      bad("11-group-unknown", "এমন বিভাগ যেটা স্কুলে নেই", "group", "groupUnknown", () => ({ group: "চিকিৎসা", fourth: "", electives: "" }));
      bad("12-fourth-unknown", "৪র্থ বিষয়ের কোড ভুল", "fourth", "subjectUnknown", () => ({ fourth: "999" }));
    }
    // right, but the import shows a warning (and still admits): age for the class, birth year
    const warn = [fresh(), fresh()];
    warn[0] = { ...warn[0], dateOfBirth: `${setup.sessionYear - cls.order - 12}-01-15`, birthRegNo: `${setup.sessionYear - cls.order - 12}${warn[0].birthRegNo!.slice(4)}` };
    warn[1] = { ...warn[1], birthRegNo: `1999${warn[1].birthRegNo!.slice(4)}` };
    files.push({ path: "_errors/20-warnings-only.csv", rows: warn, about: "ভুল নয়, শুধু সতর্কতা: সারি ২-এ শ্রেণির তুলনায় বয়স বেশি, সারি ৩-এ জন্ম নিবন্ধনের সাল জন্মসালের সাথে মেলে না" });
  }
  return files;
}

// ── Writing ────────────────────────────────────────────────────────────

const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** A file as the import's own template: Bangla headers (required ones with *), UTF-8 with BOM so Excel shows Bangla. */
export function demoCsv(f: DemoFile): string {
  const head = IMPORT_COLUMNS.map((c) => `${c.bn}${c.required ? "*" : ""}`);
  const lines = [head, ...f.rows.map((row) => IMPORT_COLUMNS.map((c) => row[c.key] ?? ""))].map((l) => l.map(cell).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** What is in the folder, for the person testing. */
export function demoReadme(school: string, files: DemoFile[], perSection: number): string {
  const lists = files.filter((f) => !f.path.startsWith("_"));
  const total = lists.reduce((s, f) => s + f.rows.length, 0);
  return [
    `# ${school}: শিক্ষার্থী ইমপোর্টের ডেমো ফাইল`,
    "",
    `\`npm run demo:csv\` দিয়ে বানানো। প্রতি শাখায় ${perSection} জন, মোট ${total} জন, ${lists.length}টি ফাইল। সব নাম, নম্বর ও ঠিকানা বানানো।`,
    "",
    "## ⚠️ ইমপোর্টের আগে",
    "- মোবাইল নম্বরগুলো `01700xxxxxx` ধাঁচের বানানো নম্বর, কিন্তু আসল কারো হতেও পারে। **ডেমো স্কুলে SMS বন্ধ রেখে** ইমপোর্ট করুন।",
    "- রোল শুরু হয়েছে প্রতিটি শাখার আগের শিক্ষার্থীদের পর থেকে। তারপর কেউ ভর্তি হলে আবার `npm run demo:csv` চালান।",
    "- প্ল্যানের ছাত্রসংখ্যার সীমা থাকলে বেশি ফাইল একসাথে নিলে সীমা পেরিয়ে যেতে পারে।",
    "",
    "## শাখা অনুযায়ী ফাইল",
    "| ফাইল | কোথায় | জন |",
    "|---|---|---|",
    ...files.filter((f) => !f.path.startsWith("_errors")).map((f) => `| \`${f.path}\` | ${f.about} | ${f.rows.length} |`),
    "",
    "## ভুল ধরার ফাইল (`_errors/`)",
    "প্রতিটিতে ৩টি ঠিক সারি, তারপর একটি ভুল সারি (ফাইলের ৫ নম্বর লাইন)। ইমপোর্ট পাতা ঠিক এই ভুলটাই দেখাবে, আর কাউকে ভর্তি করবে না।",
    "| ফাইল | যা ভুল |",
    "|---|---|",
    ...files.filter((f) => f.path.startsWith("_errors")).map((f) => `| \`${f.path}\` | ${f.about} |`),
    "",
  ].join("\n");
}
