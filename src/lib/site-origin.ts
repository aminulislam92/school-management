import type { NextRequest } from "next/server";

/** The site's address as the browser used it ("https://abc.yourapp.com"); request.url holds the server's internal one. */
export function siteOrigin(request: NextRequest) {
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}
