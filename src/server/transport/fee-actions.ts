"use server";

// The transport fee (T17.3): a route's fee and its stops' own fees, and billing up to this month.
// fee.setup (money is the admin's) and the transport module. Always `sdb`.
import { revalidatePath } from "next/cache";
import { parseAmount } from "@/lib/money";
import { toDhakaYmd } from "@/lib/dates";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission, requireFeature } from "@/server/auth/dal";
import { billTransport, saveRouteFees } from "./fees";

const PATH = "/admin/fees/transport";

/** fee.setup, and the school's plan has transport. */
async function feeAdmin() {
  const user = await assertPermission("fee.setup");
  await requireFeature("transport");
  return user;
}

export type RouteFeeState = { error?: string; values?: Record<string, string>; done?: boolean; at?: number };

/** One route's fee and its stops' (bound: the route). Empty: none (a stop: the route's). */
export async function saveRouteFeesAction(routeId: number, _prev: RouteFeeState, formData: FormData): Promise<RouteFeeState> {
  const user = await feeAdmin();
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (k === "fee" || k.startsWith("stop:")) values[k] = String(v);
  const read = (raw: string) => parseAmount(raw);
  const fee = read(values.fee ?? "");
  if (fee === null) return { error: "fee", values, at: Date.now() };
  const stops = new Map<number, string | null>();
  for (const [k, v] of Object.entries(values)) {
    if (!k.startsWith("stop:")) continue;
    const a = read(v);
    if (a === null) return { error: `stopFee:${k.slice(5)}`, values, at: Date.now() };
    stops.set(Number(k.slice(5)), a || null);
  }
  const { school, sdb } = await getSchoolDb();
  const r = await saveRouteFees(sdb, school.id, user.id, routeId, fee || null, stops);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath(PATH);
  return { done: true, values, at: Date.now() };
}

export type BillState = { made?: number; total?: string; at?: number };

/** Bill the transport fee up to this month (months not billed yet only). */
export async function billTransportAction(): Promise<BillState> {
  const user = await feeAdmin();
  const { school, sdb } = await getSchoolDb();
  const r = await billTransport(sdb, school.id, user.id, toDhakaYmd(new Date()));
  revalidatePath(PATH);
  return { made: r.made, total: r.total, at: Date.now() };
}
