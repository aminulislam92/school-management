// Menu data shared by every panel (/admin, /super, later /portal).
// Pure TypeScript, so it is unit-testable.
import type { Role } from "@prisma/client";
import { can, type Permission } from "@/server/auth/permissions";

export type NavIcon =
  | "home"
  | "students"
  | "guardians"
  | "attendance"
  | "leave"
  | "fees"
  | "feeSetup"
  | "reports"
  | "expenses"
  | "exams"
  | "marks"
  | "results"
  | "board"
  | "notices"
  | "admission"
  | "sms"
  | "staff"
  | "users"
  | "academic"
  | "settings"
  | "audit"
  | "certificate"
  | "schools"
  | "plans"
  | "subscriptions"
  | "help"
  | "lessonPlans"
  | "homework"
  | "library"
  | "transport"
  | "files"
  | "search";

export type NavItem = {
  key: string; // translation key under "nav.items"
  href: string;
  icon: NavIcon;
  permission: Permission | null; // null = everyone who can open this panel
  ready: boolean; // false = shown as "coming soon", not clickable
  also?: string[]; // other pages under this item (Fee setup → /admin/fees/discounts ...)
};

export type NavGroup = { key: string; items: NavItem[] };

/** The menu for these roles: hidden items removed, empty groups dropped. */
export function filterNav(nav: NavGroup[], roles: readonly Role[]): NavGroup[] {
  return nav
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.permission === null || can(roles, item.permission)),
    }))
    .filter((group) => group.items.length > 0);
}

/** Which item is "current" for a URL: the longest matching href (or `also` path) wins. */
export function activeHref(pathname: string, items: (string | { href: string; also?: string[] })[]): string | null {
  const paths = items.flatMap((i) => (typeof i === "string" ? [[i, i]] : [i.href, ...(i.also ?? [])].map((p) => [p, i.href])));
  const matches = paths.filter(([p]) => pathname === p || pathname.startsWith(`${p}/`));
  return matches.sort((a, b) => b[0].length - a[0].length)[0]?.[1] ?? null;
}
