/** The automation studio's vocabulary, shared by the server and the editor. */

export const AUTOMATION_TRIGGERS = [
  { key: "visitor_created", label: "A new visitor is added", short: "New visitor", description: "From the connect card, a QR code, an event, a group report or your team." },
  { key: "prayer_created", label: "A prayer request is received", short: "Prayer request", description: "Only requests linked to a person. Never shares the request itself." },
  { key: "care_created", label: "A care case is opened", short: "Care case", description: "Private notes are never shared by automations." },
  { key: "faith_decision", label: "Someone makes a faith decision", short: "Faith decision", description: "When a faith decision date in the last 30 days is recorded on a profile." },
  { key: "became_member", label: "Someone becomes a member", short: "New member", description: "When a profile's status changes to Member." },
  { key: "absence_review_opened", label: "Someone hasn't been seen lately", short: "Not seen lately", description: "When KOIN opens an absence review for them." },
  { key: "birthday", label: "It's someone's birthday", short: "Birthday", description: "Checked once a day, in your church's time zone." },
  { key: "discipleship_step_completed", label: "A discipleship step is completed", short: "Discipleship step", description: "Each step, once." },
  { key: "discipleship_stalled", label: "Discipleship has stalled", short: "Discipleship stalled", description: "No step completed for the number of days set in Church settings." },
] as const;
export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number]["key"];
export const triggerInfo = (key: string) => AUTOMATION_TRIGGERS.find((t) => t.key === key);

export const STEP_TYPES = [
  { key: "send_template", label: "Send a message", description: "From one of your templates, by WhatsApp or email. Consent rules always apply." },
  { key: "create_task", label: "Create a follow-up task", description: "For whoever looks after them." },
  { key: "assign_round_robin", label: "Give them to someone", description: "Takes turns between people with a role. Skipped if someone already looks after them." },
  { key: "notify_assignee", label: "Tell whoever looks after them", description: "A notification to their follow-up person or leader." },
  { key: "notify_role", label: "Tell everyone with a role", description: "For example all pastors." },
  { key: "add_tag", label: "Add a tag", description: "So you can find them later." },
  { key: "enrol_pathway", label: "Enrol in a discipleship pathway", description: "Skipped if they're already on it." },
] as const;
export type StepType = (typeof STEP_TYPES)[number]["key"];
export const stepLabel = (key: string) => STEP_TYPES.find((s) => s.key === key)?.label ?? key;

export const GROUP_KIND_CONDITIONS = [
  { value: "house_fellowship", label: "In a house fellowship" },
  { value: "sunday_school", label: "In a Sunday school class" },
  { value: "small_group", label: "In another group" },
  { value: "none", label: "Not in any group" },
] as const;
