// npm run cron:dev — the server's scheduler, for your own computer. Keeps calling the jobs that
// must run often (the SMS queue every minute, the phones' health every 5 minutes, unclear SPG payments every 15) on the
// running `npm run dev`. Needs CRON_SECRET in .env (16+ characters). Stop with Ctrl+C.
// Run it in a SECOND terminal, while `npm run dev` keeps running in the first one.
const given = process.env.CRON_BASE_URL;
// "localhost" can mean IPv6 (::1) or IPv4 (127.0.0.1) — on Windows Node may try the one the
// dev server isn't listening on, so without CRON_BASE_URL both are tried.
const bases = given ? [given] : ["http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000"];
const secret = process.env.CRON_SECRET || "";
if (secret.length < 16) {
  console.error("CRON_SECRET in .env must be at least 16 characters (any random text). Then run this again.");
  process.exit(1);
}

const jobs = [
  { path: "/api/cron/sms-queue", everyMin: 1 },
  { path: "/api/cron/gateway-health", everyMin: 5 },
  { path: "/api/cron/payment-reconcile", everyMin: 15 },
  { path: "/api/cron/demo-reset", everyMin: 5 },
  { path: "/api/cron/ta-sync", everyMin: 5 },
];

let base = bases[0];
let down = false;

async function post(b, path) {
  const res = await fetch(b + path, { method: "POST", headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(120_000) });
  return { status: res.status, text: (await res.text()).replace(/\s+/g, " ").slice(0, 300) };
}

async function call(path) {
  const t = new Date().toLocaleTimeString();
  let lastError = "";
  for (const b of [base, ...bases.filter((x) => x !== base)]) {
    try {
      const r = await post(b, path);
      if (down || b !== base) console.log(`${t} connected to ${b}`);
      base = b;
      down = false;
      console.log(`${t} ${path} ${r.status} ${r.text}`);
      if (r.status === 401) console.log(`   → 401: CRON_SECRET in .env isn't the one "npm run dev" read. Save .env, then restart "npm run dev".`);
      return;
    } catch (e) {
      const cause = e && typeof e === "object" && "cause" in e && e.cause ? e.cause : e;
      lastError = (cause && (cause.code || cause.message)) || String(e);
    }
  }
  if (!down) {
    console.log(`${t} ${path} — no server on ${bases.join(" / ")} (${lastError}).`);
    console.log(`   → Start "npm run dev" in another terminal and leave it running; this one keeps trying every minute.`);
  } else console.log(`${t} still waiting for "npm run dev" (${lastError})`);
  down = true;
}

let minute = 0;
async function tick() {
  for (const j of jobs) if (minute % j.everyMin === 0) await call(j.path);
  minute++;
}
console.log(`Calling the jobs on ${given ?? "localhost:3000"} every minute — Ctrl+C to stop.`);
await tick();
setInterval(tick, 60_000);
