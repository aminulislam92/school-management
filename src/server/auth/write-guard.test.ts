// T6.2: every server action that can change a school's data must pass `assertPermission`,
// which is also the view-only guard (a school whose subscription is SUSPENDED saves nothing).
// This test reads the source of every "use server" file: each exported action must call
// assertPermission itself, or call a helper in the same file that does. The few actions that
// must keep working in view-only mode (logging in and out, one's own password, the language,
// a parent picking which child to view, one's own notifications read) are listed below by name — adding one is a decision.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const OPEN: Record<string, string[]> = {
  "src/server/auth/actions.ts": ["loginAction", "logoutAction", "changePasswordAction", "forgotPasswordAction"],
  "src/server/auth/otp-actions.ts": ["otpAction"],
  "src/server/portal/portal-actions.ts": ["switchChildAction"], // a cookie: which child to show
  "src/i18n/actions.ts": ["setLocale"], // a cookie: the language
  // T6.16: asking the platform for help works even in view-only (own checks: help.request, own school)
  "src/server/help/help-actions.ts": ["createHelpRequestAction", "replyHelpAction"],
  // T6.17: leaving a school the super admin entered — like logging out (only the caller's own visit)
  "src/server/super/impersonate-actions.ts": ["leaveImpersonationAction"],
  "src/server/notifications/notification-actions.ts": ["markNotificationsReadAction", "saveNotificationPrefsAction"], // one's own bell (T14.2) and its switches (T14.6)
  // parents on the school's website (T6.9): no login; the service refuses when the school
  // doesn't take applications (plan, view-only, suspended) or the circular isn't open
  "src/server/admission/apply-actions.ts": ["applyAction", "findApplicationAction"],
  // T28: families fill in a child who already studies here, from the class's secret link: no login; the
  // service refuses when the form is off, the school is suspended or view-only, or past the limits
  "src/server/students/entry-actions.ts": ["sendEntryAction", "correctEntryAction", "findEntryAction", "sendEntryCodeAction", "checkEntryCodeAction"],
  // a visitor's "free demo" request on the product website (main domain): no login, no school's data;
  // main site only, a flood from one address refused
  "src/server/product/product-actions.ts": ["requestDemoAction"],
  // the website's result search (/results): no login, reads a published result (and counts the search);
  // only while the school turned it on, an ACTIVE school, a small sum and 10 a minute per address
  "src/server/results/public-results-actions.ts": ["lookupResultAction"],
};

/** Top-level pieces of a file (each starts at column 0): name → its text. */
function topLevel(source: string) {
  const pieces = new Map<string, { text: string; exported: boolean }>();
  const starts = [...source.matchAll(/^(export\s+)?(?:async\s+)?(?:function\s+(\w+)|const\s+(\w+)\s*=)/gm)];
  starts.forEach((m, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].index : source.length;
    const name = m[2] ?? m[3];
    pieces.set(name, { text: source.slice(m.index, end), exported: Boolean(m[1]) && /async\s+function/.test(m[0]) });
  });
  return pieces;
}

/** Exported actions that never reach assertPermission (directly or through a local helper). */
export function unguarded(source: string): string[] {
  const pieces = topLevel(source);
  const guarded = new Set([...pieces].filter(([, p]) => p.text.includes("assertPermission(")).map(([n]) => n));
  for (let grew = true; grew; ) {
    grew = false;
    for (const [name, p] of pieces) {
      if (guarded.has(name)) continue;
      if ([...guarded].some((g) => new RegExp(`\\b${g}\\(`).test(p.text))) {
        guarded.add(name);
        grew = true;
      }
    }
  }
  return [...pieces].filter(([n, p]) => p.exported && !guarded.has(n)).map(([n]) => n);
}

function serverFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const full = path.join(dir, f);
    if (statSync(full).isDirectory()) return serverFiles(full);
    if (!/\.tsx?$/.test(f) || /\.test\.tsx?$/.test(f)) return [];
    return /^\s*["']use server["']/.test(readFileSync(full, "utf8")) ? [full] : [];
  });
}

const root = process.cwd();
const files = serverFiles(path.join(root, "src")).map((f) => path.relative(root, f).split(path.sep).join("/"));

describe("write guard (view-only mode)", () => {
  it("finds the server action files", () => {
    expect(files.length).toBeGreaterThan(30);
  });

  it.each(files)("%s: every action passes assertPermission", (file) => {
    const missing = unguarded(readFileSync(path.join(root, file), "utf8"));
    expect(missing.filter((n) => !(OPEN[file] ?? []).includes(n))).toEqual([]);
  });

  it("the open list names actions that exist (so it can't rot)", () => {
    for (const [file, names] of Object.entries(OPEN)) {
      expect(files).toContain(file);
      const left = unguarded(readFileSync(path.join(root, file), "utf8"));
      for (const n of names) expect(left).toContain(n);
    }
  });

  it("the check itself catches an unguarded action, also behind a helper", () => {
    const src = `"use server";
async function ctx() {
  const user = await assertPermission("x");
  return user;
}
const wrap = async () => ctx();
export async function a() { await ctx(); }
export async function b() { await wrap(); }
export async function c() { return 1; }
export async function d() { await assertPermission("y"); }
`;
    expect(unguarded(src)).toEqual(["c"]);
  });
});
