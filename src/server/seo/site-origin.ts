// A school website's address (T19.5): its own domain, else its subdomain of the main domain.
import { rootDomain } from "@/server/super/custom-domain";

export function schoolOrigin(s: { code: string; customDomain: string | null }): string {
  return s.customDomain ? `https://${s.customDomain}` : `https://${s.code}.${rootDomain().replace(/:\d+$/, "")}`;
}
