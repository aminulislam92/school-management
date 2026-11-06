// Send some queued SMS right after the current request (a login code can't wait for the
// next minute's cron run). Outside a request (tests, jobs) it does nothing: the cron sends them.
import "server-only";
import { after } from "next/server";
import { runSmsQueue } from "./runner";

export function kickSms(ids: number[]) {
  if (ids.length === 0) return;
  try {
    after(async () => {
      await runSmsQueue(new Date(), { only: ids });
    });
  } catch {
    /* not inside a request */
  }
}
