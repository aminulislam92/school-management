// The platform's SMS money (T5.7a). Pure: no database, so it has tests. All in paisa (integers).
//   earned    credits used × the credit price (what the school paid for those SMS parts)
//   cost      what sending really cost: the SIM package's price per part, or the provider's
//   profit    earned − cost
//   cash      what schools actually paid this month for credit packages (can be more or less
//             than `earned`: credits are bought ahead and used later)
// Only SMS that went out count (sentAt set): SENT, DELIVERED, and those the operator later
// reported as not delivered (T5.5) — they kept their credits and cost money. One that never
// went out (FAILED without sentAt) gave its credits back.
export type UsageRow = { schoolId: number; driver: "PROVIDER_API" | "MOBILE_GATEWAY" | null; parts: number; credits: number; costPaisa: number; messages: number };
export type PurchaseRow = { schoolId: number; credits: number; amountPaisa: number };

export type SchoolMoney = {
  schoolId: number; messages: number; parts: number; credits: number;
  phoneParts: number; providerParts: number; phoneCost: number; providerCost: number;
  earned: number; cost: number; profit: number; boughtCredits: number; cash: number;
};

export function moneyBySchool(usage: readonly UsageRow[], purchases: readonly PurchaseRow[], creditPricePaisa: number): SchoolMoney[] {
  const ids = [...new Set([...usage.map((u) => u.schoolId), ...purchases.map((p) => p.schoolId)])];
  return ids
    .map((schoolId) => {
      const u = usage.filter((x) => x.schoolId === schoolId);
      const phone = u.filter((x) => x.driver === "MOBILE_GATEWAY");
      const provider = u.filter((x) => x.driver !== "MOBILE_GATEWAY");
      const sum = (rows: readonly UsageRow[], k: "parts" | "credits" | "costPaisa" | "messages") => rows.reduce((t, r) => t + r[k], 0);
      const credits = sum(u, "credits");
      const phoneCost = sum(phone, "costPaisa");
      const providerCost = sum(provider, "costPaisa");
      const p = purchases.filter((x) => x.schoolId === schoolId);
      const earned = credits * creditPricePaisa;
      return {
        schoolId, messages: sum(u, "messages"), parts: sum(u, "parts"), credits,
        phoneParts: sum(phone, "parts"), providerParts: sum(provider, "parts"), phoneCost, providerCost,
        earned, cost: phoneCost + providerCost, profit: earned - phoneCost - providerCost,
        boughtCredits: p.reduce((t, r) => t + r.credits, 0), cash: p.reduce((t, r) => t + r.amountPaisa, 0),
      };
    })
    .sort((a, b) => b.profit - a.profit || a.schoolId - b.schoolId);
}

export function totals(rows: readonly SchoolMoney[]): Omit<SchoolMoney, "schoolId"> {
  const keys = ["messages", "parts", "credits", "phoneParts", "providerParts", "phoneCost", "providerCost", "earned", "cost", "profit", "boughtCredits", "cash"] as const;
  return Object.fromEntries(keys.map((k) => [k, rows.reduce((t, r) => t + r[k], 0)])) as Omit<SchoolMoney, "schoolId">;
}

/** Profit as a share of what was earned (0 when nothing was earned). */
export const margin = (profit: number, earned: number) => (earned > 0 ? profit / earned : 0);
