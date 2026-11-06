// GET /api/super/export/sms-money?month=2026-11 (&format=pdf) — the super admin's reports as
// Excel / PDF (T6.3). Only on the main site (not a school's), only for SUPER_ADMIN.
import { getTenantHost } from "@/lib/tenant";
import { getCurrentUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { plain, tableFile } from "@/server/export/respond";
import { smsMoneyWorkbook } from "@/server/export/super-sms";

const REPORTS = { "sms-money": smsMoneyWorkbook };

export async function GET(request: Request, { params }: { params: Promise<{ report: string }> }) {
  const { report } = await params;
  if (!Object.hasOwn(REPORTS, report)) return plain("Not found", 404);
  if ((await getTenantHost()).kind !== "root") return plain("Not found", 404);
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return plain("Please log in", 401);
  if (!can(user.roles, "super.manage")) return plain("Forbidden", 403);
  const search = new URL(request.url).searchParams;
  const query = Object.fromEntries([...new Set(search.keys())].map((k) => [k, search.get(k) ?? ""]));
  const { table, fileName } = await REPORTS[report as keyof typeof REPORTS](query);
  return tableFile(table, fileName, query.format);
}
