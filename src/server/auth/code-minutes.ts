// How long a new code stays valid, read when the code is made (T14.7): the super admin's setting,
// or the default when there is none (or the database can't say). Codes already sent keep theirs.
import "server-only";
import { db } from "@/lib/db";
import { type CodeMinutes, minutesFor } from "@/server/super/code-rules";

export async function codeMinutes(): Promise<CodeMinutes> {
  const s = await db.platformSetting.findUnique({ where: { id: 1 }, select: { otpMinutes: true, resetCodeMinutes: true } }).catch(() => null);
  return { otp: minutesFor("otp", s?.otpMinutes), reset: minutesFor("reset", s?.resetCodeMinutes) };
}
