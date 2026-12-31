// The school site's address as the browser reached it (its own domain, its subdomain, or localhost):
// what a link or QR code made on this page must start with.
import "server-only";
import { headers } from "next/headers";

export async function siteAddress(): Promise<string> {
  const h = await headers();
  const host = h.get("host") ?? "";
  return `${h.get("x-forwarded-proto") ?? (/localhost(:\d+)?$/.test(host) ? "http" : "https")}://${host}`;
}
