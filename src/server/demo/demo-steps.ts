// The demos a demo school can be filled with, in order (T22.3), and how a result is shortened for
// the page and the audit log. No database here (the runs are in registry.ts), so the page's list
// and the unit test can use it.

export type DemoSummary = Record<string, number | string | boolean>;

export const DEMO_STEPS = ["students", "staff", "committee", "routine", "logins", "results", "exams", "admission", "finance", "library", "transport", "lessonPlans", "certificates", "files", "popups", "holidays", "notices", "timeAttendance", "notifications"] as const;
export type DemoStep = (typeof DEMO_STEPS)[number];
export const isDemoStep = (v: string): v is DemoStep => (DEMO_STEPS as readonly string[]).includes(v);

/** Numbers, yes/no and short words stay; a list becomes its length; anything else is left out. */
export function summary(r: unknown): DemoSummary {
  const out: DemoSummary = {};
  if (!r || typeof r !== "object") return out;
  for (const [k, v] of Object.entries(r)) {
    if (typeof v === "number" || typeof v === "boolean") out[k] = v;
    else if (typeof v === "string" && v.length <= 40) out[k] = v;
    else if (Array.isArray(v)) out[k] = v.length;
  }
  return out;
}
