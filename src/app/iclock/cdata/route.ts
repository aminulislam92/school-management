// /iclock/cdata — a ZKTeco machine's hello (GET) and its uploads (POST), T23.2. No login: the
// machine is known by its registered serial number (src/server/time-attendance/adms-server.ts).
import { bodyText, callerIp, refused, text } from "@/server/time-attendance/adms-http";
import { hear, hello, upload } from "@/server/time-attendance/adms-server";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const heard = await hear(url.searchParams.get("SN"), callerIp(req), new Date());
  if (!heard.ok) return refused(heard.why);
  return text(await hello(heard.device));
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const heard = await hear(url.searchParams.get("SN"), callerIp(req), new Date());
  if (!heard.ok) return refused(heard.why);
  const body = await bodyText(req);
  if (body === null) return text("TOO BIG", 413);
  const r = await upload(heard.device, url.searchParams.get("table") ?? "", url.searchParams.get("Stamp"), body);
  return text(r.text);
}
