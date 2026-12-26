import { NextResponse, type NextRequest } from "next/server";
import { maintenancePage, stoppedByMaintenance } from "@/lib/maintenance";
import { currentMaintenance } from "@/lib/maintenance-state";
import { resolveTenantHost, TENANT_KIND_HEADER, TENANT_VALUE_HEADER } from "@/lib/tenant-host";
import { SESSION_COOKIE } from "@/server/auth/session-token";
import bn from "../messages/bn.json";
import en from "../messages/en.json";

// Runs before every request: works out the school from the Host header and
// passes it to the app in request headers. Those headers are always
// overwritten here, so a browser can never fake them.

// Paths that only exist on one side.
const ROOT_ONLY = ["/super"];
const SCHOOL_ONLY = ["/admin", "/portal"];
const PROTECTED = ["/super", "/admin", "/portal"];

function startsWithAny(path: string, prefixes: string[]) {
  return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
}

export async function proxy(request: NextRequest) {
  const tenant = resolveTenantHost(
    request.headers.get("host"),
    process.env.ROOT_DOMAIN ?? "localhost",
  );
  const path = request.nextUrl.pathname;

  // Maintenance mode (T7.10): schools' sites show the page and save nothing; /super still works.
  if (stoppedByMaintenance(path, tenant.kind !== "root")) {
    const m = await currentMaintenance();
    if (m.on) {
      return new NextResponse(maintenancePage(m, { bn: bn.maintenancePage, en: en.maintenancePage }), {
        status: 503,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "600" },
      });
    }
  }

  // A school site has no super-admin panel, and the main site has no school panel.
  const isRoot = tenant.kind === "root";
  if ((isRoot && startsWithAny(path, SCHOOL_ONLY)) || (!isRoot && startsWithAny(path, ROOT_ONLY))) {
    return new NextResponse("Not found", { status: 404 });
  }

  // Quick check only: no cookie → login page. The real check (valid token,
  // right school, active user, right role) happens in requireUser().
  if (startsWithAny(path, PROTECTED) && !request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const headers = new Headers(request.headers);
  headers.set(TENANT_KIND_HEADER, tenant.kind);
  if (tenant.kind === "subdomain") headers.set(TENANT_VALUE_HEADER, tenant.code);
  else if (tenant.kind === "custom") headers.set(TENANT_VALUE_HEADER, tenant.domain);
  else headers.delete(TENANT_VALUE_HEADER);

  // Every site's tab icon is its own (the school's logo): browsers ask /favicon.ico on their own.
  if (path === "/favicon.ico") return NextResponse.rewrite(new URL("/api/favicon", request.url), { request: { headers } });
  // A school site's IndexNow key file (T19.8): /<32 hex>.txt → the route that checks it is the school's.
  const key = /^\/([0-9a-f]{32})\.txt$/.exec(path);
  if (key && !isRoot) return NextResponse.rewrite(new URL(`/api/indexnow-key?k=${key[1]}`, request.url), { request: { headers } });

  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Skip Next.js internals and static files (but not /api/files, see below).
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt)$).*)",
    // Uploaded files end in .png too, but they are app routes that need the
    // school headers set here (and must never trust headers sent by a browser).
    "/api/files/:path*",
    // The tab icon differs per school (src/app/api/favicon): the proxy sends it there.
    "/favicon.ico",
    // Each site's own robots.txt (T19.2) needs the school's headers too.
    "/robots.txt",
    // A school site's IndexNow key file (T19.8).
    "/:key([0-9a-f]{32}\\.txt)",
  ],
};
