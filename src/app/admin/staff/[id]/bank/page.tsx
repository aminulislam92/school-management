// /admin/staff/[id]/bank — where the salary goes (T11.2). The office only; the account number is
// sealed, the page shows its last 4, the whole number only on "show" (logged).
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { revealBankAction, saveBankAction } from "@/server/staff/profile-actions";
import { maskedAccount } from "@/server/staff/profile-schema";
import { BankForm } from "../../_components/profile-forms";
import { loadProfile, ProfileHead } from "../_components/profile-page";

type Params = Promise<{ id: string }>;

export default function BankPage({ params }: { params: Params }) {
  return (
    <div className="max-w-4xl space-y-4">
      <Suspense fallback={<Skeleton className="h-[24rem] w-full" />}>
        <Bank params={params} />
      </Suspense>
    </div>
  );
}

async function Bank({ params }: { params: Params }) {
  const { p } = await loadProfile(params);
  const t = await getTranslations("staffProfile");
  const s = (x: string | null) => x ?? "";
  return (
    <>
      <ProfileHead p={p} />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("bankTitle")}</CardTitle>
          <CardDescription>{t("bankOffice")}</CardDescription>
        </CardHeader>
        <CardContent>
          <BankForm
            action={saveBankAction.bind(null, p.id)}
            reveal={revealBankAction.bind(null, p.id)}
            masked={maskedAccount(p.bankAccountLast4)}
            initial={{ bankName: s(p.bankName), bankBranch: s(p.bankBranch), bankRouting: s(p.bankRouting), bankAccountName: s(p.bankAccountName) }}
          />
        </CardContent>
      </Card>
    </>
  );
}
