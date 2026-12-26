// The super admin menu (main site only). Every item needs "super.manage".
// `ready: false` items show as "coming soon" until their task is done.
import type { NavGroup } from "@/components/shell/nav-types";

export const SUPER_NAV: NavGroup[] = [
  {
    key: "main",
    items: [
      { key: "superDashboard", href: "/super", icon: "home", permission: "super.manage", ready: true },
      { key: "superManual", href: "/super/manual", icon: "help", permission: "super.manage", ready: true }, // the super admin's own manual (T24.7)
    ],
  },
  {
    key: "saas",
    items: [
      { key: "schools", href: "/super/schools", icon: "schools", permission: "super.manage", ready: true },
      { key: "superLeads", href: "/super/leads", icon: "admission", permission: "super.manage", ready: true }, // "free demo" requests from the product website
      { key: "superUsers", href: "/super/users", icon: "users", permission: "super.manage", ready: true },
      { key: "superHelp", href: "/super/help", icon: "help", permission: "super.manage", ready: true },
      { key: "plans", href: "/super/plans", icon: "plans", permission: "super.manage", ready: true },
      { key: "subscriptions", href: "/super/subscriptions", icon: "subscriptions", permission: "super.manage", ready: true },
      { key: "superSearch", href: "/super/search", icon: "search", permission: "super.manage", ready: true }, // the schools' websites and Google (T19.4)
      { key: "superStorage", href: "/super/storage", icon: "files", permission: "super.manage", ready: true },
      { key: "superSms", href: "/super/sms", icon: "sms", permission: "super.manage", ready: true },
      { key: "superSettings", href: "/super/settings", icon: "settings", permission: "super.manage", ready: true },
    ],
  },
];
