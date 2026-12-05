"use server";

// Transport (T17.1): vehicles and routes; T17.2 who rides; T17.4 messages to families. transport.manage (admin, office staff). Always `sdb`.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { sendRouteNotice } from "./notices";
import { assignRider, endRider, moveRider } from "./riders";
import { type AssignField, parseAssign, parseRoute, parseRouteNotice, parseVehicle, type RouteField, type VehicleField } from "./transport-schema";
import { saveRoute, saveVehicle } from "./transport";

const PATH = "/admin/transport";
const VEHICLE_FIELDS = ["number", "kind", "seats", "driverName", "driverPhone", "helperName", "helperPhone", "fitnessUntil", "taxTokenUntil", "routePermitUntil", "insuranceUntil", "notes"] as const;
const ROUTE_FIELDS = ["name", "vehicleId", "morningStart", "afternoonStart", "notes", "stops"] as const;
const read = (formData: FormData, keys: readonly string[]): Record<string, string> => Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "")]));

export type TransportFormState = { error?: string; values?: Record<string, string>; done?: boolean; at?: number };

/** A new vehicle (→ the list), or changes to one (`id`). */
export async function saveVehicleAction(_prev: TransportFormState, formData: FormData): Promise<TransportFormState> {
  await assertPermission("transport.manage");
  const values: Record<string, string> = { ...read(formData, VEHICLE_FIELDS), isActive: formData.get("isActive") === "on" ? "on" : "" };
  const v = parseVehicle((k: VehicleField) => values[k] ?? null);
  if (!v.ok) return { error: v.error, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const id = Number(formData.get("id") ?? 0) || null;
  const r = await saveVehicle(sdb, school.id, v.value, id, id ? values.isActive === "on" : true);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath(PATH, "layout");
  if (id) return { done: true, values, at: Date.now() };
  redirect(`${PATH}/vehicles`);
}

/** A new route (→ its page), or changes to one (`id`) with its stops. */
export async function saveRouteAction(_prev: TransportFormState, formData: FormData): Promise<TransportFormState> {
  await assertPermission("transport.manage");
  const values: Record<string, string> = { ...read(formData, ROUTE_FIELDS), isActive: formData.get("isActive") === "on" ? "on" : "" };
  const p = parseRoute((k: RouteField) => values[k] ?? null);
  if (!p.ok) return { error: p.error, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const id = Number(formData.get("id") ?? 0) || null;
  const r = await saveRoute(sdb, school.id, p.value, id, id ? values.isActive === "on" : true);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath(PATH, "layout");
  if (id) return { done: true, values, at: Date.now() };
  redirect(`${PATH}/routes/${r.id}?new=1`);
}

// ── T17.2 riders ─────────────────────────────────────────────────────────

/** Add a rider to a route (bound: the route). */
export async function assignRiderAction(routeId: number, _prev: TransportFormState, formData: FormData): Promise<TransportFormState> {
  const user = await assertPermission("transport.manage");
  const values = read(formData, ["studentCode", "stopId", "startedOn"]);
  const a = parseAssign((k: AssignField) => values[k] ?? null);
  if (!a.ok) return { error: a.error, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await assignRider(sdb, school.id, user.id, routeId, a.value);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath(PATH, "layout");
  return { done: true, values: { stopId: values.stopId, startedOn: values.startedOn, studentCode: "" }, at: Date.now() };
}

export type RiderState = { error?: string; done?: "moved" | "ended"; at?: number };

/** A rider's row: move to another stop, or end the ride on a day (bound: the ride). */
export async function riderAction(assignmentId: number, _prev: RiderState, formData: FormData): Promise<RiderState> {
  const user = await assertPermission("transport.manage");
  const { school, sdb } = await getSchoolDb();
  if (formData.get("intent") === "end") {
    const r = await endRider(sdb, school.id, user.id, assignmentId, String(formData.get("endedOn") ?? "").trim());
    if (!r.ok) return { error: r.error, at: Date.now() };
    revalidatePath(PATH, "layout");
    return { done: "ended", at: Date.now() };
  }
  const r = await moveRider(sdb, school.id, user.id, assignmentId, Number(formData.get("stopId") ?? 0));
  if (!r.ok) return { error: r.error, at: Date.now() };
  revalidatePath(PATH, "layout");
  return { done: "moved", at: Date.now() };
}

// ── T17.4 messages to a route's families ─────────────────────────────────

export type NoticeState = { error?: string; values?: Record<string, string>; told?: number; sms?: { queued: number; credits: number } | { error: string; needed?: number; balance?: number } | null; at?: number };

/** A message to the route's riders' families: the bell, SMS when asked (bound: the route). */
export async function sendRouteNoticeAction(routeId: number, _prev: NoticeState, formData: FormData): Promise<NoticeState> {
  const user = await assertPermission("transport.manage");
  const values = { body: String(formData.get("body") ?? ""), stopId: String(formData.get("stopId") ?? ""), sms: formData.get("sms") === "on" ? "on" : "" };
  const p = parseRouteNotice((k) => values[k] ?? null);
  if (!p.ok) return { error: p.error, values, at: Date.now() };
  const { school, sdb } = await getSchoolDb();
  const r = await sendRouteNotice(sdb, school.id, user, routeId, p.value);
  if (!r.ok) return { error: r.error, values, at: Date.now() };
  revalidatePath(PATH, "layout");
  return { told: r.told, sms: r.sms, values: { body: "", stopId: values.stopId, sms: values.sms }, at: Date.now() };
}
