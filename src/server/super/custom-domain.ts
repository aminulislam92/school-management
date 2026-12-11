// A school's own domain (T6.5): saved by the super admin, checked in DNS. Plain `db`.
// Requests for the domain already reach the school: src/proxy.ts sends any host that isn't
// ours to the school whose `customDomain` it is (lib/tenant.ts). SSL: on our Docker server Caddy
// gets it by itself once the CNAME is in place (deploy/Caddyfile, src/server/tls-ask.ts); behind
// Cloudflare it comes from Cloudflare for SaaS (the steps on the school's page).
import "server-only";
import { resolve4, resolveCname } from "node:dns/promises";
import { Prisma } from "@prisma/client";
import { cnameTarget, parseCustomDomain, type DomainError } from "@/lib/custom-domain";
import { db } from "@/lib/db";

export const rootDomain = () => (process.env.ROOT_DOMAIN ?? "localhost").toLowerCase();
export const domainTarget = () => cnameTarget(rootDomain(), process.env.CUSTOM_DOMAIN_TARGET);

export type SetDomainResult = { ok: true; changed: boolean; domain: string | null } | { ok: false; error: DomainError | "taken" | "notFound" | "demo" };

/** Saves (or with "" removes) the school's own domain. Another school's domain is refused. */
export async function setCustomDomain(schoolId: number, input: string, actorId: number): Promise<SetDomainResult> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { customDomain: true, isDemo: true } });
  if (!school) return { ok: false, error: "notFound" };
  if (school.isDemo && input.trim()) return { ok: false, error: "demo" }; // T22.2: a demo school stays on its subdomain
  let domain: string | null = null;
  if (input.trim()) {
    const parsed = parseCustomDomain(input, rootDomain());
    if (!parsed.ok) return parsed;
    domain = parsed.domain;
  }
  if (domain === school.customDomain) return { ok: true, changed: false, domain };
  if (domain && (await db.school.findFirst({ where: { customDomain: domain, id: { not: schoolId } }, select: { id: true } }))) return { ok: false, error: "taken" };
  try {
    await db.$transaction([
      db.school.update({ where: { id: schoolId }, data: { customDomain: domain } }),
      db.auditLog.create({
        data: { schoolId, userId: actorId, action: domain ? "DOMAIN" : "DOMAIN_REMOVE", entity: "School", entityId: String(schoolId), before: { customDomain: school.customDomain }, after: { customDomain: domain } },
      }),
    ]);
  } catch (e) {
    // two saves at once: the unique index decides
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, error: "taken" };
    throw e;
  }
  return { ok: true, changed: true, domain };
}

export type DnsCheck = {
  host: string;
  status: "ok" | "wrong" | "missing" | "error";
  found: string[]; // what the name points to now (CNAME names, or addresses)
};

const withTimeout = <T,>(p: Promise<T>, ms = 4000) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);

/** One name: a CNAME to the target is right; with no CNAME (an apex, CNAME flattening) the same addresses as the target are right too. */
async function checkName(host: string, target: string): Promise<DnsCheck> {
  try {
    const cnames = await withTimeout(resolveCname(host)).catch((e: NodeJS.ErrnoException) => (e.code === "ENODATA" || e.code === "ENOTFOUND" ? [] : Promise.reject(e)));
    if (cnames.length) {
      const found = cnames.map((c) => c.toLowerCase().replace(/\.$/, ""));
      return { host, status: found.includes(target) ? "ok" : "wrong", found };
    }
    const [mine, theirs] = await Promise.all([
      withTimeout(resolve4(host)).catch(() => [] as string[]),
      withTimeout(resolve4(target)).catch(() => [] as string[]),
    ]);
    if (mine.length === 0) return { host, status: "missing", found: [] };
    return { host, status: theirs.length && mine.every((a) => theirs.includes(a)) ? "ok" : "wrong", found: mine };
  } catch {
    return { host, status: "error", found: [] };
  }
}

/** Does the domain (and its www.) point to us yet? */
export async function checkDomainDns(domain: string): Promise<DnsCheck[]> {
  const target = domainTarget();
  return Promise.all([checkName(domain, target), checkName(`www.${domain}`, target)]);
}

/** The school's saved domain, checked (null when it has none). */
export async function checkSchoolDns(schoolId: number): Promise<DnsCheck[] | null> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { customDomain: true } });
  return school?.customDomain ? checkDomainDns(school.customDomain) : null;
}
