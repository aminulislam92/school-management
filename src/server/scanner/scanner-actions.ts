"use server";

import { headers } from "next/headers";
import { getSchoolDb } from "@/lib/tenant";
import { assertPermission, requireUser } from "@/server/auth/dal";
import { can } from "@/server/auth/permissions";
import { qrSvg } from "@/server/pdf/barcode";
import { endPairing, removePhone, startPairing } from "./scanner";

export type StartedScanner = { id: number; token: string; url: string; qrSvg: string; expiresAt: string };

/**
 * The address the phone opens. The school's own address as this browser used it, or
 * SCANNER_BASE_URL (a developer's HTTPS tunnel: a phone can't reach localhost, and its camera
 * works only on https).
 */
async function phoneBase() {
  const configured = process.env.SCANNER_BASE_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.includes(".localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Who may use the scanner: staff who look up students, or the library's desk (T16.5). */
async function scannerUser() {
  const u = await requireUser();
  return assertPermission(can(u.roles, "student.read") || !can(u.roles, "library.manage") ? "student.read" : "library.manage");
}

/** A new QR for this computer (staff who can look up students, or the library). */
export async function startScannerAction(): Promise<StartedScanner> {
  const user = await scannerUser();
  const { school, sdb } = await getSchoolDb();
  const p = await startPairing(sdb, school.id, user.id);
  const url = `${await phoneBase()}/scan/${p.token}`;
  return { id: p.id, token: p.token, url, qrSvg: qrSvg(url), expiresAt: p.expiresAt.toISOString() };
}

export async function endScannerAction(pairingId: number) {
  const user = await scannerUser();
  const { sdb } = await getSchoolDb();
  return endPairing(sdb, pairingId, user.id);
}

export async function removeScannerPhoneAction(pairingId: number, phoneId: number) {
  const user = await scannerUser();
  const { sdb } = await getSchoolDb();
  return removePhone(sdb, pairingId, phoneId, user.id);
}
