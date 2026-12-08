/**
 * The KOIN permission catalog. Single source of truth, shared by the server
 * (enforcement) and the client (hiding controls the user can't use).
 * UI hiding is a convenience only — every server action, route handler and
 * service re-checks permissions.
 */

export const PERMISSION_GROUPS = [
  {
    module: "people",
    label: "People",
    permissions: [
      { key: "people.view", label: "View people", description: "See the people directory and profiles." },
      { key: "people.create", label: "Add people", description: "Add new people and import CSV files." },
      { key: "people.edit", label: "Edit people", description: "Update profiles, tags and statuses." },
      { key: "people.delete", label: "Remove people", description: "Archive people from the directory.", sensitive: true },
      { key: "people.export", label: "Export people", description: "Download the directory as CSV.", sensitive: true },
    ],
  },
  {
    module: "followup",
    label: "Follow-Up",
    permissions: [
      { key: "followup.view", label: "View follow-up", description: "See visitors, journeys and follow-up tasks." },
      { key: "followup.create", label: "Add visitors", description: "Record new visitors and create tasks." },
      { key: "followup.assign", label: "Assign follow-up", description: "Assign and reassign visitors and tasks." },
      { key: "followup.edit", label: "Edit follow-up", description: "Move journeys between stages, reschedule tasks." },
      { key: "followup.complete", label: "Complete follow-up", description: "Record contact and complete tasks." },
    ],
  },
  {
    module: "care",
    label: "Care",
    permissions: [
      { key: "care.view", label: "View assigned care", description: "See care cases assigned to them.", sensitive: true },
      { key: "care.view_all", label: "View all care", description: "See every care case in the church.", sensitive: true },
      { key: "care.create", label: "Open care cases", description: "Open a care case for someone." },
      { key: "care.assign", label: "Assign care", description: "Assign and escalate care cases.", sensitive: true },
      { key: "care.edit", label: "Update care", description: "Update status, next actions and resolve cases." },
      {
        key: "care.private_notes",
        label: "Private pastoral notes",
        description: "Read and write confidential pastoral notes.",
        sensitive: true,
      },
    ],
  },
  {
    module: "prayer",
    label: "Prayer",
    permissions: [
      { key: "prayer.view", label: "Prayer team access", description: "See team and community prayer requests." },
      { key: "prayer.create", label: "Submit prayer", description: "Record prayer requests for people." },
      { key: "prayer.assign", label: "Assign prayer", description: "Assign requests to people or the prayer team." },
      {
        key: "prayer.manage",
        label: "Manage all prayer",
        description: "See private requests and identities, change visibility and status.",
        sensitive: true,
      },
    ],
  },
  {
    module: "discipleship",
    label: "Discipleship",
    permissions: [
      { key: "discipleship.view", label: "View discipleship", description: "See pathways, classes and participants." },
      { key: "discipleship.create", label: "Enrol & record progress", description: "Enrol participants and record steps." },
      { key: "discipleship.manage", label: "Manage pathways", description: "Create and edit pathways, steps and classes." },
    ],
  },
  {
    module: "groups",
    label: "Groups",
    permissions: [
      { key: "groups.view", label: "View own groups", description: "See groups they lead or assist." },
      { key: "groups.create", label: "Create groups", description: "Start new groups." },
      { key: "groups.manage", label: "Manage all groups", description: "See and manage every group." },
      { key: "groups.sunday_school", label: "Oversee Sunday school", description: "Manage every Sunday school class, its teachers, and who is in which class." },
      { key: "groups.house_fellowship", label: "Oversee house fellowships", description: "Manage every house fellowship, its leaders, and who is in which fellowship." },
    ],
  },
  {
    module: "messages",
    label: "Messages",
    permissions: [
      { key: "messages.view", label: "View messages", description: "See communication history." },
      { key: "messages.send", label: "Send messages", description: "Send WhatsApp, SMS and email messages." },
      { key: "messages.manage", label: "Manage templates", description: "Create and edit message templates." },
    ],
  },
  {
    module: "announcements",
    label: "Announcements",
    permissions: [
      { key: "announcements.manage", label: "Post announcements", description: "Post announcements to the team and send them to members on WhatsApp." },
    ],
  },
  {
    module: "attendance",
    label: "Attendance",
    permissions: [
      { key: "attendance.view", label: "View attendance", description: "See Sunday services, headcounts and attendance trends." },
      { key: "attendance.record", label: "Take attendance", description: "Run roll-call, record headcounts and set up services." },
    ],
  },
  {
    module: "events",
    label: "Events",
    permissions: [
      { key: "events.view", label: "View events", description: "See events and who has registered." },
      { key: "events.manage", label: "Manage events", description: "Create and edit events, manage registrations and check-in." },
    ],
  },
  {
    module: "serving",
    label: "Serving",
    permissions: [
      { key: "serving.view", label: "View rotas", description: "See serving teams, rotas and orders of service. Team leaders can schedule their own team." },
      { key: "serving.manage", label: "Manage rotas", description: "Set up teams and positions, schedule anyone and plan the order of service." },
    ],
  },
  {
    module: "giving",
    label: "Giving",
    permissions: [
      { key: "giving.view", label: "View giving", description: "See donations, fund totals and personal giving history.", sensitive: true },
      { key: "giving.manage", label: "Record giving", description: "Record gifts and offerings, manage funds and export giving.", sensitive: true },
    ],
  },
  {
    module: "reports",
    label: "Reports",
    permissions: [{ key: "reports.view", label: "View reports", description: "See church-wide reports for modules they can access." }],
  },
  {
    module: "admin",
    label: "Administration",
    permissions: [
      { key: "users.manage", label: "Manage team", description: "Invite, suspend and remove team members.", sensitive: true },
      { key: "roles.manage", label: "Manage roles", description: "Create roles and change who has which role.", sensitive: true },
      { key: "permissions.manage", label: "Manage permissions", description: "Grant or revoke individual permissions.", sensitive: true },
      { key: "organization.manage", label: "Church settings", description: "Edit the church profile, journey, call scripts and public forms." },
      { key: "automations.manage", label: "Automations", description: "Create, switch on and retry automations that message, assign and notify." },
      { key: "integrations.manage", label: "Integrations", description: "Connect WhatsApp, email and other services.", sensitive: true },
      { key: "billing.manage", label: "Billing", description: "View plan and usage, change subscription." },
      { key: "audit.view", label: "Audit log", description: "Review the organization audit log.", sensitive: true },
    ],
  },
] as const satisfies readonly {
  module: string;
  label: string;
  permissions: readonly { key: string; label: string; description: string; sensitive?: boolean }[];
}[];

export type PermissionKey = (typeof PERMISSION_GROUPS)[number]["permissions"][number]["key"];

export const ALL_PERMISSIONS: PermissionKey[] = PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.key));

const PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);
export function isPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_SET.has(value);
}

export type SystemRoleKey =
  | "owner"
  | "pastor"
  | "followup_leader"
  | "care_team"
  | "prayer_team"
  | "discipleship_leader"
  | "group_leader"
  | "finance"
  | "followup_team"
  | "sunday_school_superintendent"
  | "sunday_school_teacher"
  | "house_fellowship_coordinator"
  | "house_fellowship_leader";

/** Built-in roles created for every new church. Owners always hold every permission. */
export const SYSTEM_ROLES: Record<SystemRoleKey, { name: string; description: string; permissions: PermissionKey[] }> = {
  owner: {
    name: "Owner",
    description: "Full access to everything, including billing and team administration.",
    permissions: ALL_PERMISSIONS,
  },
  pastor: {
    name: "Pastor",
    description: "Oversees people, follow-up, care, prayer, discipleship, groups and reports.",
    permissions: [
      "people.view", "people.create", "people.edit", "people.export",
      "followup.view", "followup.create", "followup.assign", "followup.edit", "followup.complete",
      "care.view", "care.view_all", "care.create", "care.assign", "care.edit", "care.private_notes",
      "prayer.view", "prayer.create", "prayer.assign", "prayer.manage",
      "discipleship.view", "discipleship.create", "discipleship.manage",
      "groups.view", "groups.create", "groups.manage", "groups.sunday_school", "groups.house_fellowship",
      "messages.view", "messages.send", "announcements.manage",
      "reports.view",
      "attendance.view", "attendance.record",
      "events.view", "events.manage",
      "serving.view", "serving.manage",
    ],
  },
  followup_leader: {
    name: "Follow-Up Leader",
    description: "Leads the follow-up team: sees every visitor and new member, and assigns them to follow-up team members.",
    permissions: [
      "people.view", "people.create", "people.edit",
      "followup.view", "followup.create", "followup.assign", "followup.edit", "followup.complete",
      "messages.view", "messages.send",
      "attendance.view", "attendance.record",
      "events.view",
    ],
  },
  care_team: {
    name: "Care Team",
    description: "Walks with people through difficult seasons on assigned cases.",
    permissions: ["people.view", "care.view", "care.create", "care.edit", "messages.send"],
  },
  prayer_team: {
    name: "Prayer Team",
    description: "Prays for team and community requests and those assigned to them.",
    permissions: ["prayer.view", "prayer.create"],
  },
  discipleship_leader: {
    name: "Discipleship Leader",
    description: "Runs pathways and classes and tracks participant progress.",
    permissions: ["people.view", "discipleship.view", "discipleship.create", "discipleship.manage", "messages.send"],
  },
  group_leader: {
    name: "Group Leader",
    description: "Leads a small group: members, attendance and communication.",
    permissions: ["groups.view", "messages.send"],
  },
  followup_team: {
    name: "Follow-Up Team",
    description: "Works under the Follow-Up Leader: calls, visits and welcomes the visitors and new members assigned to them.",
    permissions: ["people.view", "followup.view", "followup.edit", "followup.complete", "messages.view", "messages.send", "attendance.view"],
  },
  sunday_school_superintendent: {
    name: "Sunday School Superintendent",
    description: "Leads Sunday school: sets up classes, appoints teachers and places every member in a class.",
    permissions: ["people.view", "groups.view", "groups.create", "groups.sunday_school", "attendance.view", "attendance.record", "messages.send"],
  },
  sunday_school_teacher: {
    name: "Sunday School Teacher",
    description: "Teaches a Sunday school class: its members, attendance and messages.",
    permissions: ["groups.view", "messages.send"],
  },
  house_fellowship_coordinator: {
    name: "House Fellowship Coordinator",
    description: "Leads house fellowships: sets up fellowships by area, appoints leaders and places every member in one.",
    permissions: ["people.view", "groups.view", "groups.create", "groups.house_fellowship", "attendance.view", "attendance.record", "messages.send"],
  },
  house_fellowship_leader: {
    name: "House Fellowship Leader",
    description: "Leads a house fellowship: its members, attendance and messages.",
    permissions: ["groups.view", "messages.send"],
  },
  finance: {
    name: "Finance",
    description: "Records tithes, offerings and gifts and keeps giving records accurate.",
    permissions: ["people.view", "giving.view", "giving.manage"],
  },
};

export function permissionLabel(key: string): string {
  for (const g of PERMISSION_GROUPS) for (const p of g.permissions) if (p.key === key) return p.label;
  return key;
}
