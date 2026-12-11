// Development only (T21.7): made-up income, grants and expenses for a test school, so every
// finance page has something to show. Everything goes through the real rules (heads, accounts,
// addIncome, addGrant, addExpense, addTransfer, saveBudget, budgetAlert), dated in the last 90
// days: a cash box with an opening balance and a bank account (a made-up number: only its last
// 4 digits show), a SLIP grant received by bank and partly spent, donations, shop rent, form
// sales, one income entry voided, expenses under several heads, one big expense waiting for
// approval, cash put into the bank, and this fiscal year's budget (exams near the limit, repairs
// over it, so the bell rings). Running it again adds nothing (the grant's title marks a run).
import type { PaymentMethod } from "@prisma/client";
import { toDhakaYmd } from "@/lib/dates";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { addExpense } from "@/server/expenses/expenses";
import { addTransfer, ensureAccounts, listAccounts, saveAccount } from "@/server/finance/accounts";
import { budgetAlert, saveBudget } from "@/server/finance/budget";
import { fiscalYearOf } from "@/server/finance/budget-rules";
import { activeHeads, ensureHeads } from "@/server/finance/heads";
import { addGrant, addIncome, voidIncome } from "@/server/finance/income";
import { notify } from "@/server/notifications/notify";

export const DEMO_GRANT = "SLIP অনুদান (ডেমো)";
const BANK_NAME = "সোনালী ব্যাংক — স্কুল হিসাব";
const DAY = 86_400_000;

export type FinanceDemoResult = { accounts: number; grants: number; incomes: number; voided: number; expenses: number; pending: number; transfers: number; budgets: number };
const NOTHING: FinanceDemoResult = { accounts: 0, grants: 0, incomes: 0, voided: 0, expenses: 0, pending: 0, transfers: 0, budgets: 0 };

async function headIds(sdb: SchoolDb) {
  const [inc, exp] = await Promise.all([activeHeads(sdb, "INCOME"), activeHeads(sdb, "EXPENSE")]);
  const pick = (list: { id: number; nameBn: string }[], name: string) => {
    const h = list.find((x) => x.nameBn === name);
    if (!h) throw new Error(`The head "${name}" is switched off or renamed; switch it on in /admin/finance/heads.`);
    return h;
  };
  return { inc: (n: string) => pick(inc, n), exp: (n: string) => pick(exp, n) };
}

export async function fillFinanceDemo(schoolId: number, now = new Date()): Promise<FinanceDemoResult> {
  const sdb = forSchool(schoolId);
  if (await sdb.financeGrant.findFirst({ where: { title: DEMO_GRANT }, select: { id: true } })) return { ...NOTHING };
  const users = await sdb.user.findMany({ where: { isActive: true, roles: { some: { role: { in: ["ADMIN", "ACCOUNTANT"] } } } }, orderBy: { id: "asc" }, select: { id: true, roles: { select: { role: true } } } });
  const admin = users.find((u) => u.roles.some((r) => r.role === "ADMIN"));
  if (!admin) throw new Error("The school has no admin login.");
  const clerk = users.find((u) => u.roles.some((r) => r.role === "ACCOUNTANT"))?.id ?? admin.id;
  const today = toDhakaYmd(now);
  const day = (n: number) => toDhakaYmd(new Date(now.getTime() - n * DAY));
  const start = day(90);
  const out = { ...NOTHING };

  // heads and accounts
  await ensureHeads(sdb, schoolId);
  await ensureAccounts(sdb, schoolId, today);
  const { inc, exp } = await headIds(sdb);
  const accounts = await listAccounts(sdb);
  const cash = accounts.find((a) => a.kind === "CASH" && a.isActive);
  if (!cash) throw new Error("The school has no switched-on cash account.");
  // A cash box nobody has set up yet (opening 0, from today): ৳15,000 from 90 days ago.
  if (cash.openingBalance === "0.00" && cash.openingDate > start) {
    const r = await saveAccount(sdb, schoolId, cash.id, { kind: "CASH", name: cash.name, bankName: cash.bankName, branch: cash.branch, accountNo: null, openingBalance: "15000.00", openingDate: start, methods: cash.methods, isActive: true }, admin.id);
    if (!r.ok) throw new Error(`Cash account: ${JSON.stringify(r.errors)}`);
  }
  let bank = accounts.find((a) => a.name === BANK_NAME)?.id;
  if (!bank) {
    const input = { kind: "BANK" as const, name: BANK_NAME, bankName: "সোনালী ব্যাংক পিএলসি", branch: "সদর শাখা", accountNo: "0000000004321", openingBalance: "50000.00", openingDate: start, methods: ["BANK"] as PaymentMethod[], isActive: true };
    // another account already takes bank payments: this one takes none (entries name it)
    let r = await saveAccount(sdb, schoolId, null, input, admin.id);
    if (!r.ok && r.errors.methods) r = await saveAccount(sdb, schoolId, null, { ...input, methods: [] }, admin.id);
    if (!r.ok) throw new Error(`Bank account: ${JSON.stringify(r.errors)}`);
    bank = r.id;
    out.accounts++;
  }

  // a grant, and other income
  const grant = await addGrant(sdb, schoolId, { title: DEMO_GRANT, giver: "মাধ্যমিক ও উচ্চ শিক্ষা অধিদপ্তর", purpose: "শ্রেণিকক্ষ মেরামত ও শিক্ষা উপকরণ" }, admin.id);
  out.grants++;
  type In = { d: number; head: string; amount: string; method: PaymentMethod; account: number; from: string; phone?: string; note?: string; grant?: boolean };
  const incomes: In[] = [
    { d: 60, head: "উন্নয়ন অনুদান (SLIP ইত্যাদি)", amount: "200000.00", method: "BANK", account: bank, from: "মাধ্যমিক ও উচ্চ শিক্ষা অধিদপ্তর", note: "SLIP প্রথম কিস্তি", grant: true },
    { d: 55, head: "দান ও অনুদান", amount: "25000.00", method: "CASH", account: cash.id, from: "আলহাজ্ব আব্দুর রহমান", phone: "01711000101", note: "লাইব্রেরির বই কেনার জন্য" },
    { d: 45, head: "ভাড়া আয় (দোকান, হল)", amount: "6000.00", method: "CASH", account: cash.id, from: "করিম স্টোর", note: "দোকান ভাড়া (দুই মাস)" },
    { d: 30, head: "দান ও অনুদান", amount: "10000.00", method: "BANK", account: bank, from: "প্রাক্তন শিক্ষার্থী সমিতি" },
    { d: 20, head: "ফরম ও কাগজ বিক্রি", amount: "1500.00", method: "CASH", account: cash.id, from: "ভর্তি ফরম বিক্রি" },
    { d: 15, head: "ভাড়া আয় (দোকান, হল)", amount: "3000.00", method: "CASH", account: cash.id, from: "করিম স্টোর", note: "দোকান ভাড়া" },
    { d: 6, head: "দান ও অনুদান", amount: "5000.00", method: "CASH", account: cash.id, from: "আলহাজ্ব আব্দুর রহমান", phone: "01711000101" },
  ];
  for (const x of incomes) {
    const r = await addIncome(sdb, schoolId, { date: day(x.d), headId: inc(x.head).id, amount: x.amount, method: x.method, accountId: x.account, grantId: x.grant ? grant : null, fromName: x.from, fromPhone: x.phone ?? null, fromAddress: null, note: x.note ?? null }, clerk);
    if (!r.ok) throw new Error(`Income: ${JSON.stringify(r.errors)}`);
    out.incomes++;
  }
  // a typing mistake, voided with a reason (stays listed, counted nowhere)
  const wrong = await addIncome(sdb, schoolId, { date: day(10), headId: inc("দান ও অনুদান").id, amount: "50000.00", method: "CASH", accountId: cash.id, grantId: null, fromName: "আলহাজ্ব আব্দুর রহমান", fromPhone: null, fromAddress: null, note: null }, clerk);
  if (wrong.ok && (await voidIncome(sdb, schoolId, wrong.id, "ভুল অঙ্ক লেখা হয়েছিল (৫,০০০ হবে)", admin.id)).ok) out.voided++;

  // cash put into the bank
  if ((await addTransfer(sdb, schoolId, { fromId: cash.id, toId: bank, amount: "20000.00", date: day(40), note: "নগদ টাকা ব্যাংকে জমা" }, admin.id)).ok) out.transfers++;

  // expenses (approved by the admin), one from the grant
  type Out = { d: number; head: string; amount: string; method: PaymentMethod; account: number; text: string; voucher?: string; grant?: boolean };
  const spends: Out[] = [
    { d: 58, head: "বিদ্যুৎ বিল", amount: "4200.00", method: "CASH", account: cash.id, text: "আগের মাসের বিল", voucher: "PDB-1101" },
    { d: 50, head: "মেরামত ও রক্ষণাবেক্ষণ", amount: "85000.00", method: "BANK", account: bank, text: "তিনটি শ্রেণিকক্ষের ছাদ ও দেয়াল মেরামত", voucher: "CHQ-0451", grant: true },
    { d: 42, head: "ইন্টারনেট ও ফোন", amount: "1500.00", method: "BANK", account: bank, text: "ব্রডব্যান্ড মাসিক বিল" },
    { d: 35, head: "স্টেশনারি ও ছাপা", amount: "3200.00", method: "CASH", account: cash.id, text: "খাতা, চক, মার্কার", voucher: "V-221" },
    { d: 28, head: "বিদ্যুৎ বিল", amount: "3900.00", method: "CASH", account: cash.id, text: "মাসিক বিল", voucher: "PDB-1187" },
    { d: 18, head: "পরীক্ষার খরচ", amount: "7800.00", method: "CASH", account: cash.id, text: "অর্ধবার্ষিক পরীক্ষার প্রশ্ন ছাপা ও খাতা" },
    { d: 12, head: "আসবাব ও সরঞ্জাম", amount: "18000.00", method: "BANK", account: bank, text: "বিজ্ঞানাগারের সরঞ্জাম", grant: true },
    { d: 8, head: "পরিষ্কার-পরিচ্ছন্নতা", amount: "1200.00", method: "CASH", account: cash.id, text: "ঝাড়ু, ফিনাইল" },
  ];
  for (const x of spends) {
    const head = exp(x.head);
    await addExpense(sdb, schoolId, { date: day(x.d), category: head.nameBn, description: x.text, amount: x.amount, method: x.method, voucherNo: x.voucher ?? null }, admin.id, head.id, x.account, x.grant ? { grantId: grant, grant: DEMO_GRANT } : {});
    out.expenses++;
  }
  // a big one entered by the accountant, waiting for approval (the approvers are told)
  const furniture = exp("আসবাব ও সরঞ্জাম");
  const pendingId = await addExpense(sdb, schoolId, { date: day(2), category: furniture.nameBn, description: "২০টি বেঞ্চ (কাঠমিস্ত্রির দাম)", amount: "24000.00", method: "CASH", voucherNo: null }, clerk, furniture.id, cash.id, { approval: "PENDING" });
  await notify(sdb, { schoolId, to: { permission: "finance.approve", except: clerk === admin.id ? null : clerk }, kind: "expense.pending", params: { category: furniture.nameBn, amount: "24000.00" }, link: "/admin/expenses#pending", refKey: `expense:${pendingId}:pending` });
  out.pending++;

  // this fiscal year's budget: exams near the limit, repairs over it
  const fy = fiscalYearOf(today);
  const plan: [string, string, boolean][] = [
    ["বিদ্যুৎ বিল", "50000.00", false], ["ইন্টারনেট ও ফোন", "18000.00", false], ["স্টেশনারি ও ছাপা", "30000.00", false],
    ["পরীক্ষার খরচ", "8000.00", false], ["মেরামত ও রক্ষণাবেক্ষণ", "80000.00", false], ["আসবাব ও সরঞ্জাম", "60000.00", false],
    ["পরিষ্কার-পরিচ্ছন্নতা", "12000.00", false], ["উন্নয়ন অনুদান (SLIP ইত্যাদি)", "300000.00", true], ["দান ও অনুদান", "50000.00", true],
  ];
  const have = new Set((await sdb.financeBudget.findMany({ where: { fiscalYear: fy }, select: { headId: true } })).map((b) => b.headId));
  const data = new Map<number, string | null>();
  for (const [name, amount, income] of plan) {
    const id = (income ? inc(name) : exp(name)).id;
    if (!have.has(id)) data.set(id, amount); // never over a budget the school wrote itself
  }
  out.budgets = data.size ? await saveBudget(sdb, schoolId, fy, data, admin.id) : 0;
  for (const name of ["পরীক্ষার খরচ", "মেরামত ও রক্ষণাবেক্ষণ"]) await budgetAlert(sdb, schoolId, exp(name).id, today);
  return out;
}
