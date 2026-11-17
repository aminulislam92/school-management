// GET /api/tls/ask?domain=abc.schoolapp.com.bd — asked by Caddy (deploy/Caddyfile) inside the
// Docker network before it gets an SSL certificate for a new name: 200 = yes, 404 = no.
// The Caddyfile answers 404 for /api/tls/* from outside, so only Caddy reaches this.
import { connection } from "next/server";
import { db } from "@/lib/db";
import { mayIssueCertificate } from "@/server/tls-ask";

export async function GET(request: Request) {
  await connection();
  const name = new URL(request.url).searchParams.get("domain");
  const ok = await mayIssueCertificate(name, process.env.ROOT_DOMAIN ?? "localhost", (where) =>
    db.school.findFirst({ where, select: { status: true } }),
  );
  return new Response(ok ? "ok" : "no", { status: ok ? 200 : 404 });
}
