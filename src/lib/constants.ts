/** Shared product vocabulary and defaults. */

export const NOTIFICATION_TYPES = [
  { key: "visitor.new", label: "New visitor from the connect card" },
  { key: "followup.assigned", label: "Follow-up assigned to me" },
  { key: "followup.overdue", label: "Follow-up overdue" },
  { key: "prayer.new", label: "New prayer request from the website" },
  { key: "prayer.assigned", label: "Prayer request assigned to me" },
  { key: "care.assigned", label: "Care case assigned to me" },
  { key: "care.escalated", label: "Care case escalated" },
  { key: "care.appointment", label: "Care appointments: booked, moved and the day before" },
  { key: "absence.review", label: "Someone I look after hasn't been seen lately" },
  { key: "group.update", label: "Group updates" },
  { key: "group.report", label: "Weekly group report reminders" },
  { key: "discipleship.reminder", label: "Discipleship class reminders (the day before)" },
  { key: "serving.declined", label: "Someone can't serve on a rota I schedule" },
  { key: "member.change", label: "A member asked to update their details in the member app" },
  { key: "celebrations.today", label: "Birthdays & anniversaries today" },
  { key: "announcement", label: "Church announcements" },
  { key: "automation", label: "Alerts from automations" },
  { key: "system", label: "System updates" },
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number]["key"];
/** Types a team member can also get on WhatsApp: things that need them personally, soon. */
export const WHATSAPP_NOTIFICATION_TYPES: readonly NotificationType[] = ["visitor.new", "followup.assigned", "followup.overdue", "prayer.assigned", "care.assigned", "care.escalated", "care.appointment", "absence.review", "serving.declined"];
/** Types KOIN doesn't send yet: kept for the database, hidden from preferences so no setting promises something that never arrives. */
export const NOTIFICATION_TYPES_NOT_SENT: readonly NotificationType[] = ["group.update"];

/**
 * What happened on a follow-up. `contact` outcomes mean they were actually
 * reached (the journey's "last contact" updates); the others are attempts.
 * `next` is the suggested follow-up, which the person can change.
 */
export const TASK_OUTCOMES = [
  { key: "reached", label: "Spoke with them", contact: true, next: null },
  { key: "messaged", label: "They replied to a message", contact: true, next: null },
  { key: "visited", label: "Visited in person", contact: true, next: null },
  { key: "call_back", label: "Asked me to call back", contact: true, next: { days: 1, title: "Call back" } },
  { key: "not_interested", label: "Not interested right now", contact: true, next: null },
  { key: "no_answer", label: "No answer", contact: false, next: { days: 1, title: "Try again" } },
  { key: "voicemail", label: "Left a voicemail", contact: false, next: { days: 2, title: "Try again" } },
  { key: "wrong_number", label: "Wrong number", contact: false, next: null },
] as const satisfies readonly { key: string; label: string; contact: boolean; next: { days: number; title: string } | null }[];
export type TaskOutcome = (typeof TASK_OUTCOMES)[number]["key"];
export const outcomeOf = (key: string | null | undefined) => TASK_OUTCOMES.find((o) => o.key === key);

export const ABSENCE_REVIEW_STATUS_LABELS = {
  open: "To do",
  reached_out: "Reached out",
  resolved: "Resolved",
  dismissed: "Dismissed",
} as const;

export const STAGE_MILESTONES = ["contacted", "returned", "connected"] as const;
export type StageMilestone = (typeof STAGE_MILESTONES)[number];
export const STAGE_MILESTONE_LABELS: Record<StageMilestone, string> = {
  contacted: "First contact made",
  returned: "Came back",
  connected: "Connected",
};

export const DEFAULT_FOLLOW_UP_STAGES: { name: string; isFinal: boolean; milestone?: StageMilestone }[] = [
  { name: "New visitor", isFinal: false },
  { name: "Contact required", isFinal: false },
  { name: "Contacted", isFinal: false, milestone: "contacted" },
  { name: "Responded", isFinal: false },
  { name: "Returned", isFinal: false, milestone: "returned" },
  { name: "Connected", isFinal: false, milestone: "connected" },
  { name: "Discipleship", isFinal: false },
  { name: "Member", isFinal: true },
];

export const DEFAULT_TEMPLATES = [
  {
    key: "missed_you",
    name: "We've missed you",
    category: "Care",
    body: "Hi {{first_name}}, we've missed you at {{church_name}} lately and wanted to say we're thinking of you. How are you doing? If there's anything we can pray about or help with, just reply.",
  },
  {
    key: "welcome",
    name: "Welcome",
    category: "Follow-up",
    body: "Hi {{first_name}}, welcome to {{church_name}}! Thank you for worshipping with us. We'd love to get to know you — reply anytime.",
  },
  {
    key: "follow_up",
    name: "Follow-up check-in",
    category: "Follow-up",
    body: "Hi {{first_name}}, we wanted to check in and see how you're doing. Is there anything we can pray with you about?",
  },
  {
    key: "prayer_received",
    name: "Prayer received",
    category: "Prayer",
    body: "Hi {{first_name}}, your prayer request has been received. Our prayer team is standing with you.",
  },
  {
    key: "birthday",
    name: "Birthday",
    category: "Care",
    body: "Happy birthday, {{first_name}}! Everyone at {{church_name}} is celebrating you today.",
  },
  {
    key: "group_reminder",
    name: "Group reminder",
    category: "Groups",
    body: "Hi {{first_name}}, a reminder that your small group meets tomorrow. We look forward to seeing you.",
  },
  {
    key: "discipleship_reminder",
    name: "Discipleship reminder",
    category: "Discipleship",
    body: "Hi {{first_name}}, your next discipleship class is coming up. See you there!",
  },
  {
    key: "volunteer_reminder",
    name: "Volunteer reminder",
    category: "Serving",
    body: "Hi {{first_name}}, you are scheduled to serve this Sunday. Thank you for serving!",
  },
] as const;

export const DEFAULT_FUNDS = ["Tithe", "Offering", "Building", "Welfare", "Missions"];
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const MARITAL_STATUSES = ["single", "married", "engaged", "widowed", "divorced", "separated"] as const;
export const HOUSEHOLD_ROLES = ["head", "spouse", "child", "other"] as const;
export const DONATION_METHODS = ["cash", "transfer", "card", "other", "online"] as const;
export const REGISTRATION_STATUSES = ["registered", "attended", "cancelled"] as const;

export const DEFAULT_MINISTRIES = [
  "Worship",
  "Children",
  "Youth",
  "Young Adults",
  "Men",
  "Women",
  "Hospitality",
  "Media",
  "Outreach",
  "Prayer",
];

export const DEFAULT_PATHWAY = {
  name: "Foundations",
  description: "A six-week introduction to following Jesus and belonging to a church family.",
  steps: ["Salvation", "Identity in Christ", "Prayer", "The Bible", "The Holy Spirit", "Christian Community"],
};

export const CARE_CATEGORIES = ["family", "health", "grief", "financial", "spiritual", "relationship", "crisis", "other"] as const;
export const CARE_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export const CARE_STATUSES = ["open", "assigned", "in_progress", "waiting", "resolved", "reopened"] as const;
export const PRAYER_STATUSES = ["new", "assigned", "praying", "follow_up", "answered", "closed"] as const;
export const PRAYER_VISIBILITIES = ["private", "team", "community", "anonymous"] as const;
export const PRAYER_CATEGORIES = ["general", "health", "family", "provision", "guidance", "salvation", "thanksgiving", "other"] as const;
export const PERSON_STATUSES = ["visitor", "regular", "member", "inactive"] as const;
export const CONTACT_METHODS = ["whatsapp", "call", "sms", "email", "visit", "in_person"] as const;
export const FOLLOW_UP_SOURCES = ["manual", "public_form", "qr", "event", "website", "whatsapp", "import"] as const;

/** Group kinds, in the order they're shown. */
export const GROUP_KIND_INFO = {
  sunday_school: { label: "Sunday school class", plural: "Sunday school", overseer: "Sunday School Superintendent", leader: "Teacher" },
  house_fellowship: { label: "House fellowship", plural: "House fellowships", overseer: "House Fellowship Coordinator", leader: "Leader" },
  small_group: { label: "Small group", plural: "Other groups", overseer: "", leader: "Leader" },
} as const;

export const LABELS: Record<string, string> = {
  sunday_school: "Sunday school class",
  house_fellowship: "House fellowship",
  small_group: "Small group",
  // statuses
  open: "Open",
  assigned: "Assigned",
  in_progress: "In progress",
  waiting: "Waiting",
  resolved: "Resolved",
  reopened: "Reopened",
  new: "New",
  praying: "Praying",
  follow_up: "Follow-up",
  answered: "Answered",
  closed: "Closed",
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  withdrawn: "Withdrawn",
  pending: "Pending",
  cancelled: "Cancelled",
  visitor: "Visitor",
  regular: "Regular attender",
  member: "Member",
  inactive: "Inactive",
  // priorities
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
  // visibility
  private: "Private",
  team: "Prayer team",
  community: "Community",
  anonymous: "Anonymous",
  // methods
  whatsapp: "WhatsApp",
  call: "Phone call",
  sms: "SMS",
  email: "Email",
  visit: "Home visit",
  in_person: "In person",
  // sources
  manual: "Added by team",
  public_form: "Connect card",
  qr: "QR code",
  event: "Event",
  website: "Website",
  import: "Import",
  // care categories
  family: "Family",
  health: "Health",
  grief: "Grief",
  financial: "Financial",
  spiritual: "Spiritual",
  relationship: "Relationship",
  crisis: "Crisis",
  other: "Other",
  general: "General",
  provision: "Provision",
  guidance: "Guidance",
  salvation: "Salvation",
  thanksgiving: "Thanksgiving",
  // messages
  scheduled: "Scheduled",
  queued: "Queued",
  sent: "Sent",
  delivered: "Delivered",
  read: "Read",
  failed: "Failed",
  not_sent: "Not sent",
  // people & households
  single: "Single",
  married: "Married",
  engaged: "Engaged",
  widowed: "Widowed",
  divorced: "Divorced",
  separated: "Separated",
  head: "Head of household",
  spouse: "Spouse",
  child: "Child",
  // events
  registered: "Registered",
  attended: "Attended",
  waitlisted: "Waiting list",
  pending_payment: "Awaiting payment",
  // giving
  cash: "Cash",
  transfer: "Bank transfer",
  online: "Online (Paystack)",
  card: "Card / POS",
};
export const label = (key: string | null | undefined) => (key ? (LABELS[key] ?? key) : "");
