// When a demo tool (scripts/demo-*.ts) may write made-up data (T22.1), no database: anywhere on
// a database on this computer (development); on any other database (the live server) only with
// --live and only into a school the super admin marked as a demo school. The tools that delete
// data (demo:clear, demo:clear-setup) never use this: they stay local only.

export const LOCAL_HOSTS: readonly string[] = ["localhost", "127.0.0.1", "::1", "[::1]"];

/** The host name of a DATABASE_URL ("" when it can't be read). */
export function dbHost(url: string | undefined): string {
  try {
    return new URL(url ?? "").hostname;
  } catch {
    return "";
  }
}

export type DemoRunRefusal = "live" | "notDemo" | "noSchool";

/** null = may run; otherwise why not. */
export function demoRunRefusal(r: { host: string; production: boolean; live: boolean; school: { isDemo: boolean } | null }): DemoRunRefusal | null {
  if (!r.school) return "noSchool";
  if (LOCAL_HOSTS.includes(r.host) && !r.production) return null;
  if (!r.live) return "live";
  return r.school.isDemo ? null : "notDemo";
}
