import type { MessageKey } from "@/i18n/messages/en";
import type { PermissionKey } from "./permissions";

export type NavItem = {
  href: string;
  label: string;
  /** The label in the person's language. */
  labelKey: MessageKey;
  icon: string;
  /** Visible if the user holds ANY of these (UI convenience; the server enforces access). */
  any?: PermissionKey[];
  mobile?: boolean;
};

export const MAIN_NAV: NavItem[] = [
  { href: "", label: "Overview", labelKey: "nav.overview", icon: "home", mobile: true },
  { href: "/announcements", label: "Announcements", labelKey: "nav.announcements", icon: "megaphone" },
  { href: "/people", label: "People", labelKey: "nav.people", icon: "users", any: ["people.view"], mobile: true },
  { href: "/follow-up", label: "Follow-Up", labelKey: "nav.followUp", icon: "route", any: ["followup.view"], mobile: true },
  { href: "/care", label: "Care", labelKey: "nav.care", icon: "heart", any: ["care.view", "care.view_all"] },
  { href: "/discipleship", label: "Discipleship", labelKey: "nav.discipleship", icon: "sprout", any: ["discipleship.view"] },
  { href: "/prayer", label: "Prayer", labelKey: "nav.prayer", icon: "flame", mobile: true },
  { href: "/groups", label: "Groups", labelKey: "nav.groups", icon: "circles", any: ["groups.view", "groups.manage"] },
  { href: "/attendance", label: "Attendance", labelKey: "nav.attendance", icon: "attendance", any: ["attendance.view", "attendance.record"] },
  { href: "/events", label: "Events", labelKey: "nav.events", icon: "calendar", any: ["events.view", "events.manage"] },
  { href: "/serving", label: "Serving", labelKey: "nav.serving", icon: "serving", any: ["serving.view", "serving.manage"] },
  { href: "/messages", label: "Messages", labelKey: "nav.messages", icon: "message", any: ["messages.view", "messages.send"] },
  { href: "/reports", label: "Reports", labelKey: "nav.reports", icon: "chart", any: ["reports.view"] },
];

export const ADMIN_NAV: NavItem[] = [
  { href: "/admin/team", label: "Team", labelKey: "nav.team", icon: "team", any: ["users.manage"] },
  { href: "/admin/roles", label: "Roles & Permissions", labelKey: "nav.roles", icon: "shield", any: ["roles.manage", "permissions.manage"] },
  { href: "/admin/organization", label: "Church settings", labelKey: "nav.organization", icon: "building", any: ["organization.manage"] },
  { href: "/admin/network", label: "Network", labelKey: "nav.network", icon: "network", any: ["organization.manage"] },
  { href: "/admin/automations", label: "Automations", labelKey: "nav.automations", icon: "workflow", any: ["automations.manage"] },
  { href: "/admin/integrations", label: "Integrations", labelKey: "nav.integrations", icon: "plug", any: ["integrations.manage"] },
  { href: "/admin/billing", label: "Billing", labelKey: "nav.billing", icon: "card", any: ["billing.manage"] },
  { href: "/admin/security", label: "Security", labelKey: "nav.security", icon: "lock", any: ["users.manage"] },
  { href: "/admin/audit", label: "Audit Log", labelKey: "nav.audit", icon: "scroll", any: ["audit.view"] },
];

export function visible(items: NavItem[], perms: Set<string>) {
  return items.filter((i) => !i.any || i.any.some((p) => perms.has(p)));
}
