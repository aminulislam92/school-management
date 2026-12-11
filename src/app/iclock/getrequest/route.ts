// /iclock/getrequest — a ZKTeco machine asks for work every few seconds (T23.2): the commands
// waiting for it, or "OK". Its counts come along (INFO).
import { callerIp, refused, text } from "@/server/time-attendance/adms-http";
import { hear, nextCommands } from "@/server/time-attendance/adms-server";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const now = new Date();
  const heard = await hear(url.searchParams.get("SN"), callerIp(req), now);
  if (!heard.ok) return refused(heard.why);
  return text(await nextCommands(heard.device, url.searchParams.get("INFO"), now));
}
