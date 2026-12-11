// The school's own gateway accounts (SSLCommerz store, bKash merchant, Sonali Payment Gateway), opened for one use:
// the admission application fee, or monthly and other fees from the guardian portal. Each use
// has its own switch in the payment settings; the keys are the same. Secrets are opened here only.
import "server-only";
import { open as openSecret } from "@/server/crypto/secret-box";
import type { SchoolDb } from "@/server/db/school-db";
import { isDemoSchool } from "@/server/demo/demo-guard";
import type { BkashAccount } from "./bkash";
import type { SpgAccount } from "./spg";

export type GatewayUse = "admission" | "fees";

export async function sslStore(sdb: SchoolDb, use: GatewayUse) {
  if (await isDemoSchool(sdb)) return null; // T22.2: no real payment in a demo school
  const s = await sdb.admissionPaySetting.findFirst({ select: { sslEnabled: true, feeSslEnabled: true, sslStoreId: true, sslStorePass: true, sslSandbox: true } });
  if (!s || !(use === "admission" ? s.sslEnabled : s.feeSslEnabled) || !s.sslStoreId || !s.sslStorePass) return null;
  return { storeId: s.sslStoreId, storePass: openSecret(s.sslStorePass), sandbox: s.sslSandbox };
}

export async function bkashAccount(sdb: SchoolDb, use: GatewayUse): Promise<BkashAccount | null> {
  if (await isDemoSchool(sdb)) return null;
  const s = await sdb.admissionPaySetting.findFirst({ select: { bkashEnabled: true, feeBkashEnabled: true, bkashAppKey: true, bkashAppSecret: true, bkashUsername: true, bkashPassword: true, bkashSandbox: true } });
  if (!s || !(use === "admission" ? s.bkashEnabled : s.feeBkashEnabled) || !s.bkashAppKey || !s.bkashAppSecret || !s.bkashUsername || !s.bkashPassword) return null;
  return { appKey: s.bkashAppKey, appSecret: openSecret(s.bkashAppSecret), username: s.bkashUsername, password: openSecret(s.bkashPassword), sandbox: s.bkashSandbox };
}

export async function spgAccount(sdb: SchoolDb, use: GatewayUse): Promise<SpgAccount | null> {
  if (await isDemoSchool(sdb)) return null;
  const s = await sdb.admissionPaySetting.findFirst({ select: { spgEnabled: true, feeSpgEnabled: true, spgUsername: true, spgPassword: true, spgAccountNo: true, spgSandbox: true } });
  if (!s || !(use === "admission" ? s.spgEnabled : s.feeSpgEnabled) || !s.spgUsername || !s.spgPassword || !s.spgAccountNo) return null;
  return { username: s.spgUsername, password: openSecret(s.spgPassword), accountNo: s.spgAccountNo, sandbox: s.spgSandbox };
}
