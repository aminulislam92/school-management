// npm run demo:finance -- --school demo
//
// Development only (T21.7): made-up income, grants and expenses for a test school — a bank account,
// a SLIP grant partly spent, donations, rent, form sales, one voided entry, expenses under several
// heads, one waiting for approval, cash put into the bank, and this fiscal year's budget
// (src/server/demo/finance-demo.ts). Running it again adds nothing. Refuses a database that isn't
// on this computer.
import { PrismaClient } from "@prisma/client";
import { fillFinanceDemo } from "../src/server/demo/finance-demo";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : null;
};
const code = arg("school") || "demo";

const host = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
  console.error(`Refused: only a database on this computer (DATABASE_URL host is "${host || "?"}"). This tool writes made-up money entries.`);
  process.exit(1);
}

const db = new PrismaClient();

async function main() {
  const school = await db.school.findUnique({ where: { code }, select: { id: true, nameBn: true } });
  if (!school) throw new Error(`No school with the code "${code}" (the subdomain, e.g. demo)`);
  const r = await fillFinanceDemo(school.id);
  if (r.grants === 0) {
    console.log(`${school.nameBn}: কিছু যোগ হয়নি — ডেমো আগেই চালানো হয়েছে।`);
    return;
  }
  console.log(`${school.nameBn}: ${r.accounts}টি ব্যাংক হিসাব, ${r.grants}টি অনুদান, ${r.incomes}টি আয় (${r.voided}টি বাতিল), ${r.expenses}টি খরচ, ${r.pending}টি অনুমোদনের অপেক্ষায়, ${r.transfers}টি হিসাব বদল, ${r.budgets}টি খাতে বাজেট।`);
  console.log("দেখতে: http://demo.localhost:3000/admin/finance/accounts — আয়: /admin/finance/income, খরচ: /admin/expenses, বাজেট: /admin/finance/budget, রিপোর্ট: /admin/finance/reports");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
