// The server's scheduler (T7.8): calls the app's jobs on time, in Dhaka time. Runs as the
// "cron" service of docker-compose.yml; plain Node, no packages. Every job is safe to run
// twice, so a failed daily job is simply tried again 5 minutes later (up to 3 times).
//   CRON_BASE_URL  where the app is (compose: http://app:3000)
//   CRON_SECRET    the same secret as the app's (16+ characters)
const base = (process.env.CRON_BASE_URL ?? "http://app:3000").replace(/\/+$/, "");
const secret = process.env.CRON_SECRET ?? "";
if (secret.length < 16) {
  console.error("CRON_SECRET must be at least 16 characters (the same as the app's). Jobs are not run.");
  process.exit(1);
}

/** When each job runs; `at` is Dhaka time, h:m. */
export const JOBS = [
  { path: "/api/cron/sms-queue", every: 1 }, // every minute
  { path: "/api/cron/gateway-health", every: 5 },
  { path: "/api/cron/payment-reconcile", every: 15 }, // Sonali Payment Gateway tries whose payer never came back
  { path: "/api/cron/demo-reset", every: 5 }, // demo schools whose automatic reset is due (T22.6; only demo schools)
  { path: "/api/cron/ta-sync", every: 5 }, // ZKTeco machines up to date with students and staff (T23.3)
  { path: "/api/cron/subscriptions", at: [0, 15] }, // daily
  { path: "/api/cron/late-fees", at: [0, 30] },
  { path: "/api/cron/admission-reminders", at: [10, 0] }, // the chosen's last day to get admitted (T10.2): a daytime SMS
  { path: "/api/cron/lesson-plans", at: [18, 0] }, // families: the week's class plans are out (T15.4; Friday: the coming week)
  { path: "/api/cron/library", at: [8, 0] }, // the library's bell: books due soon / late, cards ending (T16.6)
  { path: "/api/cron/transport-papers", at: [9, 0] }, // vehicles' papers ending / ended: the transport staff's bell (T17.5)
  { path: "/api/cron/files-purge", at: [3, 0] }, // files 30 days in the trash: deleted for good (T18.4)
  { path: "/api/cron/storage", at: [7, 0] }, // files at 80% / 100% of the plan's storage: the admins' bell (T18.2)
  { path: "/api/cron/search-console", at: [4, 0] }, // open schools' sitemaps to Google, statuses every 3 days (T19.5)
  // the 1st, and the 2nd and 3rd in case the server was down: a month is never billed twice
  { path: "/api/cron/monthly-invoices", at: [1, 0], days: [1, 2, 3] },
];

/** Dhaka has no daylight saving: UTC+6 all year. */
export const dhaka = (now) => {
  const d = new Date(now.getTime() + 6 * 3600_000);
  return { day: d.getUTCDate(), h: d.getUTCHours(), m: d.getUTCMinutes(), minuteOfDay: d.getUTCHours() * 60 + d.getUTCMinutes() };
};

/** The jobs due in this minute. */
export function due(now, jobs = JOBS) {
  const t = dhaka(now);
  return jobs.filter((j) => (j.every ? t.minuteOfDay % j.every === 0 : j.at[0] === t.h && j.at[1] === t.m && (!j.days || j.days.includes(t.day))));
}

const stamp = () => new Date().toISOString().replace("T", " ").slice(0, 19) + "Z";

async function call(path, tries) {
  try {
    const res = await fetch(base + path, { method: "POST", headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(300_000) });
    const text = (await res.text()).replace(/\s+/g, " ").slice(0, 300);
    const quiet = res.ok && path === "/api/cron/sms-queue" && /"sent":0,"toPhones":0,"waiting":\d+,"retry":0,"failed":0/.test(text);
    if (!quiet) console.log(`${stamp()} ${path} ${res.status} ${text}`);
    if (res.status === 401) console.log("   → 401: CRON_SECRET here is not the app's");
    if (res.ok || res.status === 401) return;
  } catch (e) {
    console.log(`${stamp()} ${path} failed: ${e?.cause?.code ?? e?.message ?? e}`);
  }
  // daily jobs: try again in 5 minutes (the frequent ones simply run again next time)
  if (tries > 1 && !JOBS.find((j) => j.path === path)?.every) setTimeout(() => call(path, tries - 1), 5 * 60_000);
}

function tick() {
  for (const j of due(new Date())) void call(j.path, 3);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(`${stamp()} scheduler started: ${JOBS.map((j) => j.path.replace("/api/cron/", "")).join(", ")} on ${base}`);
  // start each tick at the top of a minute
  setTimeout(() => {
    tick();
    setInterval(tick, 60_000);
  }, 60_000 - (Date.now() % 60_000) + 500);
}
