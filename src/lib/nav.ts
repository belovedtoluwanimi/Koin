import type { PermissionKey } from "./permissions";

export type NavItem = {
  href: string;
  label: string;
  icon: string;
  /** Visible if the user holds ANY of these (UI convenience; the server enforces access). */
  any?: PermissionKey[];
  mobile?: boolean;
};

export const MAIN_NAV: NavItem[] = [
  { href: "", label: "Overview", icon: "home", mobile: true },
  { href: "/announcements", label: "Announcements", icon: "megaphone" },
  { href: "/people", label: "People", icon: "users", any: ["people.view"], mobile: true },
  { href: "/follow-up", label: "Follow-Up", icon: "route", any: ["followup.view"], mobile: true },
  { href: "/care", label: "Care", icon: "heart", any: ["care.view", "care.view_all"] },
  { href: "/discipleship", label: "Discipleship", icon: "sprout", any: ["discipleship.view"] },
  { href: "/prayer", label: "Prayer", icon: "flame", mobile: true },
  { href: "/groups", label: "Groups", icon: "circles", any: ["groups.view", "groups.manage"] },
  { href: "/attendance", label: "Attendance", icon: "attendance", any: ["attendance.view", "attendance.record"] },
  { href: "/events", label: "Events", icon: "calendar", any: ["events.view", "events.manage"] },
  { href: "/serving", label: "Serving", icon: "serving", any: ["serving.view", "serving.manage"] },
  { href: "/giving", label: "Giving", icon: "wallet", any: ["giving.view"] },
  { href: "/messages", label: "Messages", icon: "message", any: ["messages.view", "messages.send"] },
  { href: "/reports", label: "Reports", icon: "chart", any: ["reports.view"] },
];

export const ADMIN_NAV: NavItem[] = [
  { href: "/admin/team", label: "Team", icon: "team", any: ["users.manage"] },
  { href: "/admin/roles", label: "Roles & Permissions", icon: "shield", any: ["roles.manage", "permissions.manage"] },
  { href: "/admin/organization", label: "Church settings", icon: "building", any: ["organization.manage"] },
  { href: "/admin/network", label: "Network", icon: "network", any: ["organization.manage"] },
  { href: "/admin/automations", label: "Automations", icon: "workflow", any: ["automations.manage"] },
  { href: "/admin/integrations", label: "Integrations", icon: "plug", any: ["integrations.manage"] },
  { href: "/admin/billing", label: "Billing", icon: "card", any: ["billing.manage"] },
  { href: "/admin/security", label: "Security", icon: "lock", any: ["users.manage"] },
  { href: "/admin/audit", label: "Audit Log", icon: "scroll", any: ["audit.view"] },
];

export function visible(items: NavItem[], perms: Set<string>) {
  return items.filter((i) => !i.any || i.any.some((p) => perms.has(p)));
}
