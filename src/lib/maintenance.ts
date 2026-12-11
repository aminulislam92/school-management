// Maintenance mode (T7.10): pure rules, no database — src/proxy.ts uses them on every request.
// When it is on, every school's site (its subdomain or own domain) answers with the
// maintenance page (503) and nothing can be saved there; our main site and /super keep
// working, so the super admin can switch it off. Two switches:
//   MAINTENANCE_MODE=1 in .env   works even while the database is down (needs an app restart)
//   /super/settings              the super admin's switch, in PlatformSetting (seen within ~10 s)
// While the app itself is stopped (an update, a restore) Caddy shows deploy/maintenance.html.

export type Maintenance = { on: boolean; note: string | null; until: string | null; source: "env" | "setting" | null };
export const MAINTENANCE_OFF: Maintenance = { on: false, note: null, until: null, source: null };

/** MAINTENANCE_MODE in .env: 1, true, on or yes. */
export const envMaintenance = (value: string | undefined) => /^(1|true|on|yes)$/i.test((value ?? "").trim());

/** The address the proxy asks for the super admin's switch (src/app/api/maintenance/state). */
export const MAINTENANCE_STATE_PATH = "/api/maintenance/state";

// Still open on a school's site during maintenance: money a guardian has already paid must be
// recorded (the gateways' callbacks), the SMS gateway reports what it delivered, and Caddy
// asks for certificates. Everything else waits.
const OPEN = [
  MAINTENANCE_STATE_PATH,
  "/api/tls/ask",
  "/api/fees/bkash/callback",
  "/api/fees/sslcommerz/",
  "/api/admission/bkash/callback",
  "/api/admission/sslcommerz/",
  "/api/fees/spg/return",
  "/api/admission/spg/return",
  "/api/sms/webhook/",
  "/api/sms/gateway/",
];

/**
 * Does maintenance stop this request? Only on schools' sites, and the scheduled jobs
 * (/api/cron/*) on any host: they would save things too. They run again next time. The ZKTeco
 * machines (/iclock/*, T23.2) on any host too: they keep their punches and send them again later.
 */
export function stoppedByMaintenance(path: string, onSchoolSite: boolean): boolean {
  if (path.startsWith("/api/cron/") || path.startsWith("/iclock/")) return true;
  if (!onSchoolSite) return false;
  return !OPEN.some((p) => (p.endsWith("/") ? path.startsWith(p) : path === p));
}

export type MaintenanceTexts = { title: string; body: string; until: string; note: string };

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** "১৯ নভে, ২০২৬, ১০:০০ PM" in Dhaka time, in the page's language. */
function whenText(iso: string, locale: "bn" | "en"): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }).format(d);
}

/**
 * The page every school's site shows: plain HTML, no scripts, no database; Bangla and English.
 * An expected end that has already passed isn't shown (the work took longer: "back by 8:54"
 * at 9 o'clock would only confuse).
 */
export function maintenancePage(m: Pick<Maintenance, "note" | "until">, texts: { bn: MaintenanceTexts; en: MaintenanceTexts }, now = new Date()): string {
  const ahead = m.until && new Date(m.until).getTime() > now.getTime() ? m.until : null;
  const block = (locale: "bn" | "en") => {
    const t = texts[locale];
    const when = ahead ? whenText(ahead, locale) : null;
    return [
      `<section lang="${locale}">`,
      `<h1>${escapeHtml(t.title)}</h1>`,
      `<p>${escapeHtml(t.body)}</p>`,
      when ? `<p class="until">${escapeHtml(t.until.replace("{time}", when))}</p>` : "",
      m.note ? `<p class="note"><strong>${escapeHtml(t.note)}</strong> ${escapeHtml(m.note)}</p>` : "",
      `</section>`,
    ].join("");
  };
  return `<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(texts.bn.title)} · ${escapeHtml(texts.en.title)}</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f7f9;color:#1f2937;font-family:system-ui,"Noto Sans Bengali","Hind Siliguri",sans-serif}main{max-width:34rem;margin:1.5rem;padding:2rem;background:#fff;border:1px solid #e5e7eb;border-radius:12px}h1{font-size:1.35rem;margin:0 0 .5rem}p{margin:.4rem 0;line-height:1.6}.until{color:#374151}.note{color:#4b5563;font-size:.95rem}hr{border:0;border-top:1px solid #e5e7eb;margin:1.25rem 0}</style></head><body><main>${block("bn")}<hr>${block("en")}</main></body></html>`;
}
