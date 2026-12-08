// npm run test:db — income and expense heads (T21.1): the first time, the default list plus the
// categories older expenses were typed under, linked (once only); add (a name once a kind),
// rename (its expenses follow), switch off, move; another school's heads never touched.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { addHead, activeHeads, ensureHeads, expenseHeadNamed, listHeads, moveHead, renameHead, setHeadActive } from "./heads";
import { DEFAULT_HEADS } from "./heads-schema";

const run = Date.now().toString(36);
let S: number;
let O: number;
let actor: number;
const sdb = () => forSchool(S);
const expense = (category: string) => db.expense.create({ data: { schoolId: S, category, amount: "100.00", date: new Date("2026-11-01"), createdById: actor } });

beforeAll(async () => {
  S = (await db.school.create({ data: { code: `fh-${run}`, nameBn: "খাত", nameEn: "Heads", levels: [] } })).id;
  O = (await db.school.create({ data: { code: `fh2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  actor = (await db.user.create({ data: { schoolId: S, email: `fh-${run}@x.test` } })).id;
  await expense("বিদ্যুৎ বিল"); // a default's Bangla name
  await expense("Electricity"); // the same head in English
  await expense("চা-নাস্তা"); // typed, not in the list
});

afterAll(async () => {
  await db.expense.deleteMany({ where: { schoolId: S } });
  await db.financeHead.deleteMany({ where: { schoolId: { in: [S, O] } } });
  await db.auditLog.deleteMany({ where: { schoolId: S } });
  await db.user.deleteMany({ where: { schoolId: S } });
  await db.school.deleteMany({ where: { id: { in: [S, O] } } });
});

describe("finance heads (T21.1)", () => {
  it("the first time: the defaults plus the typed category; older expenses linked; once only", async () => {
    expect(await ensureHeads(sdb(), S)).toBe(true);
    expect(await ensureHeads(sdb(), S)).toBe(false);
    const heads = await listHeads(sdb());
    expect(heads.filter((h) => h.kind === "INCOME")).toHaveLength(DEFAULT_HEADS.INCOME.length);
    const exp = heads.filter((h) => h.kind === "EXPENSE");
    expect(exp).toHaveLength(DEFAULT_HEADS.EXPENSE.length + 1);
    expect(exp.at(-1)?.nameBn).toBe("চা-নাস্তা");
    const power = exp.find((h) => h.nameBn === "বিদ্যুৎ বিল")!;
    expect(power._count.expenses).toBe(2);
    expect(await db.expense.count({ where: { schoolId: S, headId: null } })).toBe(0);
  });

  it("add (a name once), rename (expenses follow), switch off (gone from the form), move", async () => {
    expect(await addHead(sdb(), S, "INCOME", { nameBn: "প্রাক্তন শিক্ষার্থীদের দান", nameEn: null }, actor)).toEqual({ ok: true });
    expect(await addHead(sdb(), S, "INCOME", { nameBn: "প্রাক্তন শিক্ষার্থীদের দান", nameEn: null }, actor)).toEqual({ ok: false, error: "taken" });
    const tea = (await expenseHeadNamed(sdb(), "চা-নাস্তা"))!;
    expect(await renameHead(sdb(), S, tea.id, { nameBn: "আপ্যায়ন", nameEn: "Hospitality" }, actor)).toEqual({ ok: true });
    expect((await db.expense.findFirstOrThrow({ where: { schoolId: S, headId: tea.id } })).category).toBe("আপ্যায়ন");
    await setHeadActive(sdb(), S, tea.id, false, actor);
    expect((await activeHeads(sdb(), "EXPENSE")).some((h) => h.id === tea.id)).toBe(false);
    expect(await expenseHeadNamed(sdb(), "আপ্যায়ন")).toBeNull();
    await moveHead(sdb(), S, tea.id, -1, actor);
    const exp = (await listHeads(sdb(), "EXPENSE")).map((h) => h.nameBn);
    expect(exp.indexOf("আপ্যায়ন")).toBe(exp.length - 2);
  });

  it("another school's head can't be renamed", async () => {
    const other = await db.financeHead.create({ data: { schoolId: O, kind: "EXPENSE", nameBn: "অন্যের খাত" } });
    expect(await renameHead(sdb(), S, other.id, { nameBn: "দখল", nameEn: null }, actor)).toEqual({ ok: false, error: "notFound" });
  });
});
