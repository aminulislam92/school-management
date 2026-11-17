// May the web server (Caddy, T7.8) get an SSL certificate for this name? Caddy asks before it
// requests one from Let's Encrypt for a name it hasn't seen ("on-demand TLS"), so a stranger
// pointing their domain at our server can't make us request certificates for it.
// Yes for: our own domain and www, a school's subdomain, a school's own domain (and its www)
// — while the school isn't CLOSED. Pure: the school lookup comes in.
import { normalizeHost, resolveTenantHost } from "@/lib/tenant-host";

export type SchoolLookup = (where: { code: string } | { customDomain: string }) => Promise<{ status: string } | null>;

export async function mayIssueCertificate(name: string | null | undefined, rootDomain: string, findSchool: SchoolLookup): Promise<boolean> {
  const host = normalizeHost(name ?? "");
  const root = normalizeHost(rootDomain);
  if (!host || !root || root === "localhost" || host.length > 253 || !/^[a-z0-9.-]+$/.test(host)) return false;
  if (host === root || host === `www.${root}`) return true;

  const tenant = resolveTenantHost(host, root);
  // anything else under our domain that isn't a school code (a.b.root, api.root) resolves to root: no
  if (tenant.kind === "root") return false;
  const school = await findSchool(tenant.kind === "subdomain" ? { code: tenant.code } : { customDomain: tenant.domain });
  return !!school && school.status !== "CLOSED";
}
