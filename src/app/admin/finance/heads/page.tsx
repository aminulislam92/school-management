// /admin/finance/heads — the school's income and expense heads (খাত, T21.1): the default list to
// start with (and the categories older expenses were typed under), renamed, added, switched off,
// ordered. finance.setup (ADMIN); the money module (fees).
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getSchoolDb } from "@/lib/tenant";
import { requirePermission } from "@/server/auth/dal";
import { ensureHeads, listHeads } from "@/server/finance/heads";
import { MAX_HEADS } from "@/server/finance/heads-schema";
import { HeadsEditor } from "./heads-editor";
import { ApprovalLimitForm } from "./limit-form";
import { approvalLimit } from "@/server/expenses/expenses";

export default async function FinanceHeadsPage() {
  const t = await getTranslations("financeHeads");
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/expenses" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t("back")}</Link>
        <h1 className="mt-2 text-2xl font-semibold">{t("title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("hint")}</p>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-5xl" />}>
        <Heads />
      </Suspense>
    </div>
  );
}

async function Heads() {
  await requirePermission("finance.setup");
  const { school, sdb } = await getSchoolDb();
  await ensureHeads(sdb, school.id);
  const [rows, limit] = await Promise.all([listHeads(sdb), approvalLimit(sdb)]);
  const of = (kind: "INCOME" | "EXPENSE") => rows.filter((r) => r.kind === kind).map((r) => ({ id: r.id, nameBn: r.nameBn, nameEn: r.nameEn ?? "", isActive: r.isActive, uses: r._count.expenses + r._count.incomes }));
  return (
    <div className="grid max-w-6xl gap-6 xl:grid-cols-2">
      <div className="rounded-lg border p-4 xl:col-span-2"><ApprovalLimitForm current={limit} /></div>
      <HeadsEditor kind="EXPENSE" rows={of("EXPENSE")} max={MAX_HEADS} />
      <HeadsEditor kind="INCOME" rows={of("INCOME")} max={MAX_HEADS} />
    </div>
  );
}
