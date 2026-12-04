"use server";

// Transport (T17.1): vehicles and routes. transport.manage (admin, office staff). Always `sdb`.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission } from "@/server/auth/dal";
import { parseRoute, parseVehicle, type RouteField, type VehicleField } from "./transport-schema";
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
