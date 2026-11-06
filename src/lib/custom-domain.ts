// A school's own domain (T6.5, PRD 2, decision 12): how it is typed in and checked. Pure (no
// database, no network) so the super admin's form and the server share it, with unit tests.
//
//   "https://www.ABC-School.edu.bd/login" → "abc-school.edu.bd"
// "www." is dropped: the app treats www.<domain> and <domain> as the same school
// (resolveTenantHost in tenant-host.ts strips it too).

export type DomainError = "format" | "ours";
export type DomainResult = { ok: true; domain: string } | { ok: false; error: DomainError };

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** Cleans up what was typed and checks it is a real domain that isn't ours. */
export function parseCustomDomain(input: string, rootDomain: string): DomainResult {
  let raw = input.trim().toLowerCase();
  if (!raw) return { ok: false, error: "format" };
  raw = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//, ""); // scheme
  raw = raw.split(/[/?#]/)[0]; // path, query
  raw = raw.replace(/:\d+$/, "").replace(/\.$/, ""); // port, trailing dot
  let host: string;
  try {
    host = new URL(`http://${raw}`).hostname; // also turns a Bangla (IDN) name into xn--…
  } catch {
    return { ok: false, error: "format" };
  }
  if (raw.includes("@") || raw.includes(" ")) return { ok: false, error: "format" };
  host = host.replace(/^www\./, "");
  const labels = host.split(".");
  if (host.length > 253 || labels.length < 2 || !labels.every((l) => LABEL.test(l))) return { ok: false, error: "format" };
  const tld = labels.at(-1)!;
  if (!/^[a-z]{2,63}$/.test(tld) && !tld.startsWith("xn--")) return { ok: false, error: "format" }; // also refuses an IP address
  const root = rootDomain.trim().toLowerCase().replace(/:\d+$/, "");
  if (host === "localhost" || host === root || host.endsWith(`.${root}`)) return { ok: false, error: "ours" };
  return { ok: true, domain: host };
}

/** Where the school's CNAME must point. */
export const cnameTarget = (rootDomain: string, configured?: string | null) => (configured?.trim() || `schools.${rootDomain}`).toLowerCase().replace(/\.$/, "");
