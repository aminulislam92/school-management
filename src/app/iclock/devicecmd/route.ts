// /iclock/devicecmd — a ZKTeco machine says what came of our commands (T23.2): "ID=…&Return=…" a line.
import { bodyText, callerIp, refused, text } from "@/server/time-attendance/adms-http";
import { commandResults, hear } from "@/server/time-attendance/adms-server";

export async function POST(req: Request) {
  const url = new URL(req.url);
  const now = new Date();
  const heard = await hear(url.searchParams.get("SN"), callerIp(req), now);
  if (!heard.ok) return refused(heard.why);
  const body = await bodyText(req);
  if (body === null) return text("TOO BIG", 413);
  await commandResults(heard.device, body, now);
  return text("OK");
}
