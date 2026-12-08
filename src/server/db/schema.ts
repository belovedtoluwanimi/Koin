/**
 * KOIN database schema.
 *
 * Conventions
 * - Every tenant-owned table has `organization_id` (FK → organizations, cascade)
 *   and is protected by a Postgres Row-Level Security policy (see
 *   drizzle/0001_rls.sql). Application code must query tenant tables through
 *   `runInTenant()` which sets `koin.org_id` for the transaction.
 * - Global tables (users, sessions, auth tokens, plans, permission catalog,
 *   organizations) are not tenant-scoped.
 * - Soft deletion (`deleted_at`) is used for records people care about
 *   recovering or auditing (people, groups, cases, prayer requests, orgs).
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const citext = customType<{ data: string }>({ dataType: () => "citext" });
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () =>
  ts("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const orgId = () =>
  uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });

/* ───────────────────────────── Enums ───────────────────────────── */

export const membershipStatus = pgEnum("membership_status", ["active", "suspended", "removed"]);
export const subscriptionStatus = pgEnum("subscription_status", ["trialing", "active", "past_due", "canceled"]);
export const authTokenKind = pgEnum("auth_token_kind", ["email_verification", "password_reset"]);
export const personStatus = pgEnum("person_status", ["visitor", "regular", "member", "inactive"]);
export const attendanceKind = pgEnum("attendance_kind", ["service", "group", "class", "event"]);
export const followUpSource = pgEnum("follow_up_source", [
  "manual",
  "public_form",
  "qr",
  "event",
  "website",
  "whatsapp",
  "import",
]);
export const followUpStatus = pgEnum("follow_up_status", ["active", "completed", "closed"]);
export const contactMethod = pgEnum("contact_method", ["whatsapp", "call", "sms", "email", "visit", "in_person"]);
export const taskStatus = pgEnum("task_status", ["pending", "completed", "cancelled"]);
export const careCategory = pgEnum("care_category", [
  "family",
  "health",
  "grief",
  "financial",
  "spiritual",
  "relationship",
  "crisis",
  "other",
]);
export const carePriority = pgEnum("care_priority", ["low", "normal", "high", "urgent"]);
export const careStatus = pgEnum("care_status", ["open", "assigned", "in_progress", "waiting", "resolved", "reopened"]);
export const participantStatus = pgEnum("participant_status", ["active", "paused", "completed", "withdrawn"]);
export const prayerVisibility = pgEnum("prayer_visibility", ["private", "team", "community", "anonymous"]);
export const prayerStatus = pgEnum("prayer_status", ["new", "assigned", "praying", "follow_up", "answered", "closed"]);
export const prayerUrgency = pgEnum("prayer_urgency", ["normal", "urgent"]);
export const messageChannel = pgEnum("message_channel", ["whatsapp", "email", "sms"]);
export const messageDirection = pgEnum("message_direction", ["outbound", "inbound"]);
export const messageStatus = pgEnum("message_status", [
  "scheduled",
  "queued",
  "sent",
  "delivered",
  "read",
  "failed",
  "not_sent",
]);
export const integrationProvider = pgEnum("integration_provider", ["whatsapp", "email", "sms", "paystack"]);
export const integrationStatus = pgEnum("integration_status", ["connected", "disconnected", "error"]);
export const automationTrigger = pgEnum("automation_trigger", [
  "visitor_created",
  "prayer_created",
  "care_created",
  "faith_decision",
  "became_member",
  "absence_review_opened",
  "birthday",
  "discipleship_step_completed",
  "discipleship_stalled",
]);
/** What reaching a follow-up stage means, for reports and attention (independent of the stage's name or position). */
export const stageMilestone = pgEnum("stage_milestone", ["contacted", "returned", "connected"]);
/** What happened when someone followed up. The first five mean contact was made. */
export const absenceReviewStatus = pgEnum("absence_review_status", ["open", "reached_out", "resolved", "dismissed"]);
export const taskOutcome = pgEnum("task_outcome", ["reached", "messaged", "visited", "call_back", "not_interested", "no_answer", "voicemail", "wrong_number"]);
export const jobStatus = pgEnum("job_status", ["pending", "running", "done", "failed"]);
export const householdRole = pgEnum("household_role", ["head", "spouse", "child", "other"]);
/** waitlisted: the event was full; pending_payment: a paid ticket whose place is held until hold_until. */
export const eventRegistrationStatus = pgEnum("event_registration_status", ["registered", "attended", "cancelled", "waitlisted", "pending_payment"]);
export const donationMethod = pgEnum("donation_method", ["cash", "transfer", "card", "other", "online"]);
export const broadcastStatus = pgEnum("broadcast_status", ["draft", "sending", "sent"]);

/* ─────────────────────────── Global tables ─────────────────────────── */

export const users = pgTable("users", {
  id: id(),
  email: citext("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  emailVerifiedAt: ts("email_verified_at"),
  phone: text("phone"),
  /** Appearance preference: "system" | "light" | "dark". */
  theme: text("theme").notNull().default("system"),
  /** Interface language they chose (en, yo, ig, ha, fr); null = the church's, or their browser's. */
  language: text("language"),
  lastLoginAt: ts("last_login_at"),
  /** Two-step verification: the authenticator secret, encrypted at rest. Set during setup, active once totpEnabledAt is set. */
  totpSecret: text("totp_secret"),
  totpEnabledAt: ts("totp_enabled_at"),
  /** Last accepted 30-second time step, so a code can't be replayed. */
  totpLastStep: integer("totp_last_step"),
  /** SHA-256 hashes of unused one-time backup codes. */
  backupCodes: jsonb("backup_codes").$type<string[]>().notNull().default([]),
  /** Hashes of devices this account has signed in from, for new-sign-in alerts. */
  knownDevices: jsonb("known_devices").$type<string[]>().notNull().default([]),
  /** A demo persona (/demo): can look around the demo church but never change anything. */
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 hash of the session token; the raw token only lives in the cookie. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    userAgent: text("user_agent"),
    ipAddress: text("ip_address"),
    /** Password accepted, waiting for the two-step code. Grants no access until cleared. */
    twoFactorPending: boolean("two_factor_pending").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: authTokenKind("kind").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: createdAt(),
  },
  (t) => [index("auth_tokens_user_idx").on(t.userId, t.kind)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: ts("window_start").notNull().defaultNow(),
});

/** Catalog of every permission KOIN understands. Synced from code (src/lib/permissions.ts). */
export const permissions = pgTable("permissions", {
  key: text("key").primaryKey(),
  module: text("module").notNull(),
  label: text("label").notNull(),
  description: text("description").notNull(),
  sensitive: boolean("sensitive").notNull().default(false),
});

export const subscriptionPlans = pgTable("subscription_plans", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  currency: text("currency").notNull().default("NGN"),
  /** Prices in minor units (kobo), VAT included. */
  priceMonthlyMinor: integer("price_monthly_minor").notNull().default(0),
  priceYearlyMinor: integer("price_yearly_minor").notNull().default(0),
  /** Feature limits; `null` means unlimited. */
  limits: jsonb("limits").$type<PlanLimits>().notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export type PlanLimits = {
  people: number | null;
  teamUsers: number | null;
  whatsappMessagesPerMonth: number | null;
  /** 0 = SMS isn't part of the plan. */
  smsPerMonth: number | null;
  automations: number | null;
  storageMb: number | null;
};

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  logoFileId: uuid("logo_file_id"),
  coverFileId: uuid("cover_file_id"),
  address: text("address"),
  city: text("city"),
  country: text("country"),
  timezone: text("timezone").notNull().default("Africa/Lagos"),
  /** Language of the church's public pages and member app, unless someone chooses their own. */
  language: text("language").notNull().default("en"),
  phone: text("phone"),
  email: text("email"),
  website: text("website"),
  socialLinks: jsonb("social_links").$type<Record<string, string>>().notNull().default({}),
  size: text("size"),
  churchType: text("church_type"),
  primaryAdminId: uuid("primary_admin_id").references(() => users.id, { onDelete: "set null" }),
  onboardingStep: integer("onboarding_step").notNull().default(0),
  onboardingCompletedAt: ts("onboarding_completed_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  /** Set when the church's data has been erased (the row stays only to keep its payment records). */
  deletedAt: ts("deleted_at"),
  /** The owner asked to delete the church: it's locked, and erased on this date unless they cancel. */
  deletionScheduledFor: ts("deletion_scheduled_for"),
  deletionRequestedAt: ts("deletion_requested_at"),
  deletionRequestedById: uuid("deletion_requested_by_id").references(() => users.id, { onDelete: "set null" }),
  deletionReason: text("deletion_reason"),
  deletionReminderSentAt: ts("deletion_reminder_sent_at"),
  /** The public demo church (/demo): read-only for everyone, rebuilt every night. */
  isDemo: boolean("is_demo").notNull().default(false),
  /** The network (group of branches) this church belongs to. Its admins see combined counts only. */
  networkId: uuid("network_id").references(() => networks.id, { onDelete: "set null" }),
  networkJoinedAt: ts("network_joined_at"),
});

/**
 * A network: several churches (branches) under one leadership. Global, not tenant data: it holds no
 * personal information. Its admins see combined counts for its churches; each church's own data stays
 * behind that church's row-level security, and a church joins only when its own administrator agrees.
 */
export const networks = pgTable("networks", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  /** The link a church's administrator opens to join. Changing it stops old links working. */
  joinToken: text("join_token").notNull().unique(),
  createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const networkAdmins = pgTable(
  "network_admins",
  {
    networkId: uuid("network_id")
      .notNull()
      .references(() => networks.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addedById: uuid("added_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.networkId, t.userId] })],
);

/* ─────────────────────── Tenant: access control ─────────────────────── */

export const organizationSettings = pgTable("organization_settings", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  ministries: text("ministries").array().notNull().default(sql`'{}'::text[]`),
  followUpDueHours: integer("follow_up_due_hours").notNull().default(48),
  /** A follow-up still not done this many hours after it was due is escalated to the follow-up leaders. */
  escalateAfterHours: integer("escalate_after_hours").notNull().default(48),
  absenceThresholdWeeks: integer("absence_threshold_weeks").notNull().default(3),
  discipleshipStallDays: integer("discipleship_stall_days").notNull().default(21),
  publicFormsEnabled: boolean("public_forms_enabled").notNull().default(true),
  /** Members can sign in to the member app at /m/<church>. */
  memberAppEnabled: boolean("member_app_enabled").notNull().default(true),
  /** Who must use two-step verification: "off", "leaders" (owners and administrators) or "everyone". */
  requireTwoFactor: text("require_two_factor").notNull().default("off"),
  /** Sign team members out after this many minutes without activity; null = never. */
  idleTimeoutMinutes: integer("idle_timeout_minutes"),
  notificationDefaults: jsonb("notification_defaults")
    .$type<Record<string, { inApp: boolean; email: boolean; whatsapp: boolean; push?: boolean }>>()
    .notNull()
    .default({}),
  /** Membership numbers: shown as prefix + 4 digits, e.g. "GCC-0042". */
  membershipPrefix: text("membership_prefix").notNull().default(""),
  /** Give a number automatically when someone becomes a member. */
  membershipAuto: boolean("membership_auto").notNull().default(true),
  /** The next number to hand out (see koin_next_member_number in migration 0025). */
  membershipNext: integer("membership_next").notNull().default(1),
  updatedAt: updatedAt(),
});

export const roles = pgTable(
  "roles",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    description: text("description"),
    /** Stable key for built-in roles (e.g. "pastor"); null for custom roles. */
    systemKey: text("system_key"),
    isOwner: boolean("is_owner").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("roles_org_name_uq").on(t.organizationId, t.name)],
);

export const rolePermissions = pgTable(
  "role_permissions",
  {
    organizationId: orgId(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionKey: text("permission_key")
      .notNull()
      .references(() => permissions.key, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionKey] })],
);

export const organizationMemberships = pgTable(
  "organization_memberships",
  {
    id: id(),
    organizationId: orgId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    status: membershipStatus("status").notNull().default("active"),
    title: text("title"),
    /** Per-member overrides on top of the role. */
    grantedPermissions: text("granted_permissions").array().notNull().default(sql`'{}'::text[]`),
    revokedPermissions: text("revoked_permissions").array().notNull().default(sql`'{}'::text[]`),
    joinedAt: ts("joined_at").notNull().defaultNow(),
    lastActiveAt: ts("last_active_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("memberships_org_user_uq").on(t.organizationId, t.userId),
    index("memberships_user_idx").on(t.userId),
  ],
);

export const invitations = pgTable(
  "invitations",
  {
    id: id(),
    organizationId: orgId(),
    email: citext("email").notNull(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    invitedById: uuid("invited_by_id").references(() => users.id, { onDelete: "set null" }),
    expiresAt: ts("expires_at").notNull(),
    acceptedAt: ts("accepted_at"),
    revokedAt: ts("revoked_at"),
    createdAt: createdAt(),
  },
  (t) => [index("invitations_org_idx").on(t.organizationId, t.email)],
);

export const files = pgTable("files", {
  id: id(),
  organizationId: orgId(),
  uploadedById: uuid("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
  contentType: text("content_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  /** Public files (logos) may be served without authentication. */
  isPublic: boolean("is_public").notNull().default(false),
  /** The file itself, while it's kept in the database (no file storage set up, or not moved yet). */
  data: bytea("data"),
  /** Where the file is in file storage (an S3-compatible bucket), once it's there. */
  storageKey: text("storage_key"),
  createdAt: createdAt(),
});

/* ───────────────────────────── People ───────────────────────────── */

export const people = pgTable(
  "people",
  {
    id: id(),
    organizationId: orgId(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull().default(""),
    preferredName: text("preferred_name"),
    email: citext("email"),
    phone: text("phone"),
    dateOfBirth: date("date_of_birth"),
    gender: text("gender"),
    address: text("address"),
    city: text("city"),
    photoFileId: uuid("photo_file_id").references(() => files.id, { onDelete: "set null" }),
    status: personStatus("status").notNull().default("visitor"),
    firstVisitAt: date("first_visit_at"),
    joinedAt: date("joined_at"),
    faithDecisionAt: date("faith_decision_at"),
    assignedLeaderId: uuid("assigned_leader_id").references(() => users.id, { onDelete: "set null" }),
    ministries: text("ministries").array().notNull().default(sql`'{}'::text[]`),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    /** General (non-pastoral) notes. Pastoral notes live in care_notes. */
    notes: text("notes"),
    whatsappOptIn: boolean("whatsapp_opt_in").notNull().default(false),
    /** Agreed to receive SMS (used directly, and when WhatsApp can't reach them). */
    smsOptIn: boolean("sms_opt_in").notNull().default(false),
    /** Set when the person replied STOP on WhatsApp. Only they can undo it (by replying START). */
    whatsappOptOutAt: ts("whatsapp_opt_out_at"),
    /** Someone following up reported the phone number as wrong. Cleared when the number is changed. */
    phoneFlaggedAt: ts("phone_flagged_at"),
    /** Set when the person used the unsubscribe link in a church email. */
    emailOptOutAt: ts("email_opt_out_at"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: ts("deleted_at"),
    weddingAnniversary: date("wedding_anniversary"),
    /** "single" | "married" | "widowed" | "divorced" | "separated". */
    maritalStatus: text("marital_status"),
    /** Set when this record was merged into another: it stays archived and can't be restored. */
    mergedIntoId: uuid("merged_into_id").references((): AnyPgColumn => people.id, { onDelete: "set null" }),
    /** Unique within the church. Given automatically when someone becomes a member (if the church wants that). */
    membershipNumber: text("membership_number"),
    /** The church's own profile fields: { [customFieldId]: value }. */
    custom: jsonb("custom").$type<Record<string, string | number | boolean>>().notNull().default({}),
  },
  (t) => [
    index("people_org_name_idx").on(t.organizationId, t.lastName, t.firstName),
    index("people_org_status_idx").on(t.organizationId, t.status),
    index("people_org_email_idx").on(t.organizationId, t.email),
    index("people_org_phone_idx").on(t.organizationId, t.phone),
    uniqueIndex("people_org_membership_number_uq").on(t.organizationId, t.membershipNumber).where(sql`${t.membershipNumber} is not null`),
    index("people_name_trgm_idx").using(
      "gin",
      sql`(lower(${t.firstName} || ' ' || ${t.lastName})) gin_trgm_ops`,
    ),
  ],
);

export const attendance = pgTable(
  "attendance",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    kind: attendanceKind("kind").notNull(),
    groupId: uuid("group_id").references(() => groups.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    recordedById: uuid("recorded_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    /** Set for Sunday roll-call (kind = service). */
    occurrenceId: uuid("occurrence_id").references(() => serviceOccurrences.id, { onDelete: "cascade" }),
    /** Set when attendance comes from an event registration (kind = event). */
    eventId: uuid("event_id").references(() => events.id, { onDelete: "cascade" }),
    /** Set for a discipleship class (kind = class). */
    sessionId: uuid("session_id").references((): AnyPgColumn => discipleshipSessions.id, { onDelete: "cascade" }),
  },
  (t) => [
    index("attendance_person_idx").on(t.organizationId, t.personId, t.date),
    index("attendance_group_idx").on(t.groupId, t.date),
    uniqueIndex("attendance_occurrence_person_uq").on(t.occurrenceId, t.personId),
    uniqueIndex("attendance_event_person_uq").on(t.eventId, t.personId),
    uniqueIndex("attendance_session_person_uq").on(t.sessionId, t.personId),
  ],
);

/* ───────────────────────────── Groups ───────────────────────────── */

export const groups = pgTable(
  "groups",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    description: text("description"),
    category: text("category"),
    /** sunday_school | house_fellowship | small_group. A person belongs to at most one Sunday school class and one house fellowship. */
    kind: text("kind").notNull().default("small_group"),
    leaderId: uuid("leader_id").references(() => users.id, { onDelete: "set null" }),
    assistantLeaderId: uuid("assistant_leader_id").references(() => users.id, { onDelete: "set null" }),
    meetingDay: text("meeting_day"),
    meetingTime: text("meeting_time"),
    location: text("location"),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("groups_org_idx").on(t.organizationId, t.name), index("groups_leader_idx").on(t.leaderId), index("groups_org_kind_idx").on(t.organizationId, t.kind)],
);

/** A visitor named in a group report: created as a visitor with follow-up when the report is sent. */
export type ReportVisitor = { name: string; phone: string | null; personId: string | null };

/**
 * The leader's weekly report for one meeting of a group (house fellowship,
 * cell, class). One per group per meeting date; sending it again updates it.
 * Who came is stored as group attendance; `present` is the count at the time.
 */
export const groupReports = pgTable(
  "group_reports",
  {
    id: id(),
    organizationId: orgId(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    meetingDate: date("meeting_date").notNull(),
    /** False when the meeting didn't hold (the reason goes in notes). */
    met: boolean("met").notNull().default(true),
    present: integer("present").notNull().default(0),
    visitors: jsonb("visitors").$type<ReportVisitor[]>().notNull().default([]),
    testimonies: text("testimonies"),
    prayerPoints: text("prayer_points"),
    /** Offering in the church currency's minor unit (kobo), if one was taken. */
    offeringMinor: bigint("offering_minor", { mode: "number" }),
    offeringConfirmedAt: ts("offering_confirmed_at"),
    offeringConfirmedById: uuid("offering_confirmed_by_id").references(() => users.id, { onDelete: "set null" }),
    notes: text("notes"),
    /** Something the coordinator should know or act on. */
    needsAttention: text("needs_attention"),
    submittedById: uuid("submitted_by_id").references(() => users.id, { onDelete: "set null" }),
    submittedAt: ts("submitted_at").notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("group_reports_group_date_uq").on(t.groupId, t.meetingDate), index("group_reports_org_date_idx").on(t.organizationId, t.meetingDate)],
);

export const groupMembers = pgTable(
  "group_members",
  {
    organizationId: orgId(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    joinedAt: ts("joined_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.personId] }), index("group_members_person_idx").on(t.personId)],
);

/**
 * Someone who usually comes and hasn't been seen lately, put in front of a
 * leader to reach out. One review per absence: `lastSeen` (the last day they
 * came) identifies it, so the weekly scan never opens a second one for the
 * same absence. Nothing is sent without a person approving it.
 */
/**
 * A team member set an attention item aside: "handled" hides it until what it
 * shows changes (the fingerprint); "snoozed" hides it until `until`.
 */
export const attentionDismissals = pgTable(
  "attention_dismissals",
  {
    id: id(),
    organizationId: orgId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    /** What the item showed when it was set aside: its count and the people in it. */
    fingerprint: text("fingerprint").notNull(),
    /** Null for "handled". */
    until: ts("until"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("attention_dismissals_uq").on(t.organizationId, t.userId, t.itemKey)],
);

export const absenceReviews = pgTable(
  "absence_reviews",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    lastSeen: date("last_seen").notNull(),
    status: absenceReviewStatus("status").notNull().default("open"),
    assignedToId: uuid("assigned_to_id").references(() => users.id, { onDelete: "set null" }),
    /** Why it was given to them: "group", "leader", "follow_up", "pastor". */
    assignedBecause: text("assigned_because"),
    outcome: text("outcome"),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
    resolvedById: uuid("resolved_by_id").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: ts("resolved_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("absence_reviews_person_period_uq").on(t.organizationId, t.personId, t.lastSeen),
    index("absence_reviews_org_status_idx").on(t.organizationId, t.status),
    index("absence_reviews_assignee_idx").on(t.assignedToId, t.status),
  ],
);

/* ──────────────────────────── Follow-up ──────────────────────────── */

export const followUpStages = pgTable(
  "follow_up_stages",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    /** Reaching this stage completes the journey. */
    isFinal: boolean("is_final").notNull().default(false),
    /** Reaching this stage means the person was contacted / came back / got connected. At most one stage per church each. */
    milestone: stageMilestone("milestone"),
    /** Suggested words for calls at this stage, shown on the call list. */
    script: text("script"),
    createdAt: createdAt(),
  },
  (t) => [
    index("follow_up_stages_org_idx").on(t.organizationId, t.position),
    uniqueIndex("follow_up_stages_milestone_uq").on(t.organizationId, t.milestone).where(sql`${t.milestone} is not null`),
  ],
);

export const followUps = pgTable(
  "follow_ups",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    stageId: uuid("stage_id")
      .notNull()
      .references(() => followUpStages.id, { onDelete: "restrict" }),
    assignedToId: uuid("assigned_to_id").references(() => users.id, { onDelete: "set null" }),
    source: followUpSource("source").notNull().default("manual"),
    status: followUpStatus("status").notNull().default("active"),
    howHeard: text("how_heard"),
    wantsContact: boolean("wants_contact").notNull().default(true),
    wantsGroup: boolean("wants_group").notNull().default(false),
    visitDate: date("visit_date").notNull(),
    lastContactAt: ts("last_contact_at"),
    completedAt: ts("completed_at"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("follow_ups_org_status_idx").on(t.organizationId, t.status, t.stageId),
    index("follow_ups_person_idx").on(t.personId),
    index("follow_ups_assignee_idx").on(t.assignedToId),
  ],
);

export const followUpTasks = pgTable(
  "follow_up_tasks",
  {
    id: id(),
    organizationId: orgId(),
    followUpId: uuid("follow_up_id").references(() => followUps.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    method: contactMethod("method").notNull().default("whatsapp"),
    assignedToId: uuid("assigned_to_id").references(() => users.id, { onDelete: "set null" }),
    dueAt: ts("due_at").notNull(),
    status: taskStatus("status").notNull().default("pending"),
    /** Free-text note about how it went. */
    outcome: text("outcome"),
    /** What happened, as a choice (reached, no answer, wrong number…), so it can be counted. */
    result: taskOutcome("result"),
    /** When follow-up leaders were told it's still not done (once). */
    escalatedAt: ts("escalated_at"),
    completedAt: ts("completed_at"),
    completedById: uuid("completed_by_id").references(() => users.id, { onDelete: "set null" }),
    overdueNotifiedAt: ts("overdue_notified_at"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("tasks_org_status_due_idx").on(t.organizationId, t.status, t.dueAt),
    index("tasks_assignee_idx").on(t.assignedToId, t.status),
    index("tasks_follow_up_idx").on(t.followUpId),
  ],
);

export type AutomationStep =
  | { type: "assign_round_robin"; roleKey?: string }
  | { type: "send_template"; templateKey: string; delayHours?: number }
  | { type: "create_task"; title: string; method: (typeof contactMethod.enumValues)[number]; dueInHours: number }
  | { type: "notify_assignee"; message?: string }
  | { type: "notify_role"; roleKey: string; message?: string }
  | { type: "add_tag"; tag: string }
  | { type: "enrol_pathway"; pathwayId: string };

/** Who an automation applies to. Every condition that is set must match. */
export type AutomationConditions = { statuses?: string[]; tag?: string; groupKind?: string; ageMin?: number; ageMax?: number };

/** One step's result in a run. */
export type AutomationRunStep = { index: number; type: string; status: "ok" | "failed" | "skipped" | "scheduled"; detail?: string; at: string };

export const automations = pgTable("automations", {
  id: id(),
  organizationId: orgId(),
  name: text("name").notNull(),
  trigger: automationTrigger("trigger").notNull(),
  isEnabled: boolean("is_enabled").notNull().default(true),
  steps: jsonb("steps").$type<AutomationStep[]>().notNull(),
  conditions: jsonb("conditions").$type<AutomationConditions>().notNull().default({}),
  /** Set for KOIN's ready-made automations, so each is offered once. */
  starterKey: text("starter_key"),
  /** Round-robin cursor so assignment rotates fairly. */
  cursor: integer("cursor").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * One automation running for one event (a visitor, a prayer request, a
 * birthday…). `eventKey` identifies the event, so each automation runs once
 * per event however often the trigger fires.
 */
export const automationRuns = pgTable(
  "automation_runs",
  {
    id: id(),
    organizationId: orgId(),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    trigger: automationTrigger("trigger").notNull(),
    eventKey: text("event_key").notNull(),
    personId: uuid("person_id").references(() => people.id, { onDelete: "set null" }),
    subject: jsonb("subject").$type<Record<string, unknown>>().notNull(),
    /** "ok", "failed" (at least one step failed) or "running". */
    status: text("status").notNull().default("running"),
    log: jsonb("log").$type<AutomationRunStep[]>().notNull().default([]),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("automation_runs_event_uq").on(t.automationId, t.eventKey), index("automation_runs_org_created_idx").on(t.organizationId, t.createdAt)],
);

export const scheduledJobs = pgTable(
  "scheduled_jobs",
  {
    id: id(),
    organizationId: orgId(),
    kind: text("kind").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    runAt: ts("run_at").notNull(),
    status: jobStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    /** When a worker claimed it. A job "running" for too long was interrupted and is recovered. */
    startedAt: ts("started_at"),
    /** Optional: the same key can only be queued once per church (e.g. one automation step for one visitor). */
    dedupeKey: text("dedupe_key"),
    createdAt: createdAt(),
  },
  (t) => [
    index("jobs_due_idx").on(t.status, t.runAt),
    uniqueIndex("jobs_dedupe_idx").on(t.organizationId, t.dedupeKey).where(sql`${t.dedupeKey} is not null`),
  ],
);

/* ────────────────────────────── Care ────────────────────────────── */

export const careCases = pgTable(
  "care_cases",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    category: careCategory("category").notNull().default("other"),
    priority: carePriority("priority").notNull().default("normal"),
    status: careStatus("status").notNull().default("open"),
    assignedToId: uuid("assigned_to_id").references(() => users.id, { onDelete: "set null" }),
    nextAction: text("next_action"),
    nextActionAt: ts("next_action_at"),
    escalatedAt: ts("escalated_at"),
    escalatedToId: uuid("escalated_to_id").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: ts("resolved_at"),
    resolutionSummary: text("resolution_summary"),
    openedById: uuid("opened_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [
    index("care_org_status_idx").on(t.organizationId, t.status, t.priority),
    index("care_assignee_idx").on(t.assignedToId),
    index("care_person_idx").on(t.personId),
  ],
);

export const careNotes = pgTable(
  "care_notes",
  {
    id: id(),
    organizationId: orgId(),
    caseId: uuid("case_id")
      .notNull()
      .references(() => careCases.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    /** Private pastoral notes require `care.private_notes`. */
    isPrivate: boolean("is_private").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("care_notes_case_idx").on(t.caseId, t.createdAt)],
);

/** A counselling appointment on a care case. Seen only by those who can see the case, and the counsellor. */
export const careAppointments = pgTable(
  "care_appointments",
  {
    id: id(),
    organizationId: orgId(),
    caseId: uuid("case_id")
      .notNull()
      .references(() => careCases.id, { onDelete: "cascade" }),
    counsellorId: uuid("counsellor_id").references(() => users.id, { onDelete: "set null" }),
    startsAt: ts("starts_at").notNull(),
    durationMinutes: integer("duration_minutes").notNull().default(60),
    /** "in_person" | "phone" | "video" */
    mode: text("mode").notNull().default("in_person"),
    /** A room, an address, a phone number or a video link. */
    location: text("location"),
    /** "scheduled" | "done" | "missed" | "cancelled" */
    status: text("status").notNull().default("scheduled"),
    reminderSentAt: ts("reminder_sent_at"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("care_appointments_case_idx").on(t.caseId, t.startsAt),
    index("care_appointments_org_starts_idx").on(t.organizationId, t.startsAt),
    index("care_appointments_counsellor_idx").on(t.counsellorId, t.startsAt),
  ],
);

/* ─────────────────────────── Discipleship ─────────────────────────── */

export const discipleshipPathways = pgTable("discipleship_pathways", {
  id: id(),
  organizationId: orgId(),
  name: text("name").notNull(),
  description: text("description"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const discipleshipSteps = pgTable(
  "discipleship_steps",
  {
    id: id(),
    organizationId: orgId(),
    pathwayId: uuid("pathway_id")
      .notNull()
      .references(() => discipleshipPathways.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    resourceUrl: text("resource_url"),
    assignment: text("assignment"),
    /** Removed from the pathway. Kept (hidden) so the record of who completed it isn't lost. */
    archivedAt: ts("archived_at"),
    createdAt: createdAt(),
  },
  (t) => [index("disc_steps_pathway_idx").on(t.pathwayId, t.position)],
);

export const discipleshipSessions = pgTable(
  "discipleship_sessions",
  {
    id: id(),
    organizationId: orgId(),
    pathwayId: uuid("pathway_id")
      .notNull()
      .references(() => discipleshipPathways.id, { onDelete: "cascade" }),
    stepId: uuid("step_id").references(() => discipleshipSteps.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    startsAt: ts("starts_at").notNull(),
    location: text("location"),
    leaderId: uuid("leader_id").references(() => users.id, { onDelete: "set null" }),
    /** The day-before reminder went out (cleared when the time changes). */
    reminderSentAt: ts("reminder_sent_at"),
    createdAt: createdAt(),
  },
  (t) => [index("disc_sessions_org_idx").on(t.organizationId, t.startsAt)],
);

export const discipleshipParticipants = pgTable(
  "discipleship_participants",
  {
    id: id(),
    organizationId: orgId(),
    pathwayId: uuid("pathway_id")
      .notNull()
      .references(() => discipleshipPathways.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    mentorId: uuid("mentor_id").references(() => users.id, { onDelete: "set null" }),
    status: participantStatus("status").notNull().default("active"),
    startedAt: ts("started_at").notNull().defaultNow(),
    lastProgressAt: ts("last_progress_at"),
    completedAt: ts("completed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("disc_participant_uq").on(t.pathwayId, t.personId),
    index("disc_participants_org_idx").on(t.organizationId, t.status),
    index("disc_participants_person_idx").on(t.personId),
  ],
);

export const discipleshipProgress = pgTable(
  "discipleship_progress",
  {
    organizationId: orgId(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => discipleshipParticipants.id, { onDelete: "cascade" }),
    stepId: uuid("step_id")
      .notNull()
      .references(() => discipleshipSteps.id, { onDelete: "cascade" }),
    completedAt: ts("completed_at").notNull().defaultNow(),
    recordedById: uuid("recorded_by_id").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.participantId, t.stepId] })],
);

/* ───────────────────────────── Prayer ───────────────────────────── */

export const prayerRequests = pgTable(
  "prayer_requests",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id").references(() => people.id, { onDelete: "set null" }),
    submitterName: text("submitter_name"),
    submitterContact: text("submitter_contact"),
    body: text("body").notNull(),
    category: text("category").notNull().default("general"),
    urgency: prayerUrgency("urgency").notNull().default("normal"),
    visibility: prayerVisibility("visibility").notNull().default("team"),
    status: prayerStatus("status").notNull().default("new"),
    source: followUpSource("source").notNull().default("manual"),
    prayedCount: integer("prayed_count").notNull().default(0),
    answeredAt: ts("answered_at"),
    testimony: text("testimony"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [
    index("prayer_org_status_idx").on(t.organizationId, t.status, t.createdAt),
    index("prayer_person_idx").on(t.personId),
  ],
);

export const prayerAssignments = pgTable(
  "prayer_assignments",
  {
    organizationId: orgId(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => prayerRequests.id, { onDelete: "cascade" }),
    assigneeId: uuid("assignee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assignedById: uuid("assigned_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.requestId, t.assigneeId] }), index("prayer_assign_user_idx").on(t.assigneeId)],
);

export const prayerLogs = pgTable(
  "prayer_logs",
  {
    id: id(),
    organizationId: orgId(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => prayerRequests.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("prayer_logs_request_idx").on(t.requestId)],
);

/* ──────────────────────────── Messaging ──────────────────────────── */

export const messageTemplates = pgTable(
  "message_templates",
  {
    id: id(),
    organizationId: orgId(),
    key: text("key").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    channel: messageChannel("channel").notNull().default("whatsapp"),
    subject: text("subject"),
    body: text("body").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("templates_org_key_uq").on(t.organizationId, t.key)],
);

export const messages = pgTable(
  "messages",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id").references(() => people.id, { onDelete: "set null" }),
    channel: messageChannel("channel").notNull(),
    direction: messageDirection("direction").notNull().default("outbound"),
    toAddress: text("to_address").notNull(),
    subject: text("subject"),
    body: text("body").notNull(),
    templateId: uuid("template_id").references(() => messageTemplates.id, { onDelete: "set null" }),
    status: messageStatus("status").notNull(),
    statusReason: text("status_reason"),
    providerMessageId: text("provider_message_id"),
    scheduledFor: ts("scheduled_for"),
    sentAt: ts("sent_at"),
    /** Set just before KOIN hands the message to the provider, so an interrupted send is never repeated blindly. */
    deliveryStartedAt: ts("delivery_started_at"),
    sentById: uuid("sent_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    broadcastId: uuid("broadcast_id").references(() => broadcasts.id, { onDelete: "set null" }),
    /** Public image sent with the message (WhatsApp image + caption). */
    mediaUrl: text("media_url"),
  },
  (t) => [
    index("messages_org_created_idx").on(t.organizationId, t.createdAt),
    index("messages_person_idx").on(t.personId, t.createdAt),
    index("messages_status_idx").on(t.status, t.scheduledFor),
    index("messages_broadcast_idx").on(t.broadcastId),
  ],
);

export const integrations = pgTable(
  "integrations",
  {
    id: id(),
    organizationId: orgId(),
    provider: integrationProvider("provider").notNull(),
    status: integrationStatus("status").notNull().default("disconnected"),
    /** AES-256-GCM encrypted JSON credentials. Never sent to the client. */
    encryptedConfig: text("encrypted_config"),
    /** Non-secret display metadata, e.g. a masked phone number. */
    displayInfo: jsonb("display_info").$type<Record<string, string>>().notNull().default({}),
    connectedById: uuid("connected_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("integrations_org_provider_uq").on(t.organizationId, t.provider)],
);

/* ────────────────────────── Notifications ────────────────────────── */

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    organizationId: orgId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    readAt: ts("read_at"),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.organizationId, t.userId, t.readAt, t.createdAt)],
);

export const notificationPreferences = pgTable(
  "notification_preferences",
  {
    organizationId: orgId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    inApp: boolean("in_app").notNull().default(true),
    email: boolean("email").notNull().default(false),
    whatsapp: boolean("whatsapp").notNull().default(false),
    /** Push to the person's phones and computers (only matters once they turn it on for a device). */
    push: boolean("push").notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId, t.type] })],
);

/**
 * A device (browser) that gets push notifications for a team member, across
 * all their churches. The endpoint is the browser's push service address.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /** e.g. "Chrome on Windows". */
    label: text("label").notNull(),
    createdAt: createdAt(),
    lastSentAt: ts("last_sent_at"),
  },
  (t) => [uniqueIndex("push_subscriptions_endpoint_uq").on(t.endpoint), index("push_subscriptions_user_idx").on(t.userId)],
);

/** A profile field a church adds for itself, e.g. "Baptised?" or "Department". */
export const customFields = pgTable(
  "custom_fields",
  {
    id: id(),
    organizationId: orgId(),
    label: text("label").notNull(),
    /** "text" | "number" | "date" | "select" | "yes_no" */
    type: text("type").notNull(),
    /** The choices, for "select". */
    options: text("options").array().notNull().default(sql`'{}'::text[]`),
    position: integer("position").notNull().default(0),
    /** Hidden from forms; values already entered are kept. */
    archivedAt: ts("archived_at"),
    createdAt: createdAt(),
  },
  (t) => [index("custom_fields_org_idx").on(t.organizationId, t.position)],
);

/* ───────────────────────── Activity & audit ───────────────────────── */

export const activities = pgTable(
  "activities",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id").references(() => people.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    type: text("type").notNull(),
    summary: text("summary").notNull(),
    /** Permission a viewer must hold to see this activity entry. */
    permission: text("permission").notNull(),
    resourceType: text("resource_type"),
    resourceId: uuid("resource_id"),
    occurredAt: ts("occurred_at").notNull().defaultNow(),
  },
  (t) => [
    index("activities_person_idx").on(t.personId, t.occurredAt),
    index("activities_org_idx").on(t.organizationId, t.occurredAt),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    organizationId: orgId(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    resourceType: text("resource_type"),
    resourceId: text("resource_id"),
    summary: text("summary").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: text("ip_address"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_org_created_idx").on(t.organizationId, t.createdAt)],
);

/* ───────────────────────────── Billing ───────────────────────────── */

export const subscriptions = pgTable("subscriptions", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  planCode: text("plan_code")
    .notNull()
    .references(() => subscriptionPlans.code),
  status: subscriptionStatus("status").notNull().default("trialing"),
  currentPeriodEnd: ts("current_period_end"),
  /** How the current plan came about: free, paid (Paystack), pilot (promo link) or manual (set by the KOIN team). */
  source: text("source").$type<"free" | "paid" | "pilot" | "manual">().notNull().default("free"),
  interval: text("interval").$type<"month" | "year">(),
  /** What was paid for the current period (minor units), used to credit unused days on a plan change. */
  pricePaidMinor: integer("price_paid_minor"),
  /** Don't renew; drop to Free when the period ends. */
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  /** Reusable Paystack card authorization (encrypted), for automatic renewals. */
  encryptedAuthorization: text("encrypted_authorization"),
  card: jsonb("card").$type<{ brand: string; last4: string; expMonth: string; expYear: string; bank?: string | null }>(),
  billingEmail: text("billing_email"),
  promoCode: text("promo_code"),
  /** When a renewal first failed or a free period ran out without payment; the plan drops to Free 7 days later. */
  pastDueSince: ts("past_due_since"),
  /** Last renewal reminder sent for the current period: "month" | "week" | "day". */
  reminderStage: text("reminder_stage"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const paymentStatus = pgEnum("payment_status", ["pending", "success", "failed", "abandoned"]);

/** Every attempt to pay for KOIN (checkout or automatic renewal). */
export const payments = pgTable(
  "payments",
  {
    id: id(),
    organizationId: orgId(),
    /** Our reference, also Paystack's transaction reference. */
    reference: text("reference").notNull().unique(),
    kind: text("kind").$type<"checkout" | "renewal">().notNull(),
    planCode: text("plan_code")
      .notNull()
      .references(() => subscriptionPlans.code),
    interval: text("interval").$type<"month" | "year">().notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull().default("NGN"),
    status: paymentStatus("status").notNull().default("pending"),
    channel: text("channel"),
    failureReason: text("failure_reason"),
    paidAt: ts("paid_at"),
    periodEnd: ts("period_end"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("payments_org_created_idx").on(t.organizationId, t.createdAt)],
);

/** Special sign-up links (pilot churches, partners): a plan free for a number of months. Global, managed by the KOIN team. */
export const promoCodes = pgTable("promo_codes", {
  code: text("code").primaryKey(),
  /** Who it's for, e.g. "Hope Chapel, Ikeja". */
  label: text("label").notNull(),
  planCode: text("plan_code")
    .notNull()
    .references(() => subscriptionPlans.code),
  freeMonths: integer("free_months").notNull().default(12),
  maxRedemptions: integer("max_redemptions").notNull().default(1),
  redemptionCount: integer("redemption_count").notNull().default(0),
  expiresAt: ts("expires_at"),
  revokedAt: ts("revoked_at"),
  createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const promoRedemptions = pgTable("promo_redemptions", {
  id: id(),
  /** One promotion per church. */
  organizationId: uuid("organization_id")
    .notNull()
    .unique()
    .references(() => organizations.id, { onDelete: "cascade" }),
  code: text("code")
    .notNull()
    .references(() => promoCodes.code),
  redeemedById: uuid("redeemed_by_id").references(() => users.id, { onDelete: "set null" }),
  freeUntil: ts("free_until").notNull(),
  createdAt: createdAt(),
});

/* ─────────────────────────── Sunday services ─────────────────────────── */

export const services = pgTable(
  "services",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    /** 0 = Sunday … 6 = Saturday. */
    weekday: integer("weekday").notNull().default(0),
    /** Local start time, "HH:MM". */
    time: text("time"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("services_org_idx").on(t.organizationId, t.weekday, t.time)],
);

export const serviceOccurrences = pgTable(
  "service_occurrences",
  {
    id: id(),
    organizationId: orgId(),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    /** Ushers' headcount tally (anonymous). First-timers are included in the totals. */
    men: integer("men").notNull().default(0),
    women: integer("women").notNull().default(0),
    children: integer("children").notNull().default(0),
    firstTimers: integer("first_timers").notNull().default(0),
    /** Self check-in: the secret in the QR link, and when check-in closes. */
    checkinToken: text("checkin_token"),
    checkinUntil: ts("checkin_until"),
    notes: text("notes"),
    recordedById: uuid("recorded_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("service_occurrences_checkin_token_uq").on(t.checkinToken),
    uniqueIndex("service_occurrences_service_date_uq").on(t.serviceId, t.date),
    index("service_occurrences_org_date_idx").on(t.organizationId, t.date),
  ],
);

/* ───────────────────────────── Member app ───────────────────────────── */

/**
 * A member's sign-in to the member app (/m/<church>). Separate from team `users` on purpose: a member
 * account is tied to one person in one church and can never hold team roles or permissions.
 */
export const memberAccounts = pgTable(
  "member_accounts",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    lastLoginAt: ts("last_login_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("member_accounts_person_uq").on(t.personId)],
);

export const memberSessions = pgTable(
  "member_sessions",
  {
    /** SHA-256 hash of the session token; the raw token only lives in the cookie. */
    id: text("id").primaryKey(),
    organizationId: orgId(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => memberAccounts.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    userAgent: text("user_agent"),
    ipAddress: text("ip_address"),
    createdAt: createdAt(),
  },
  (t) => [index("member_sessions_account_idx").on(t.accountId)],
);

/** A sign-in code (and, by email, a one-tap link) sent to a member. Only hashes are stored. */
export const memberLoginCodes = pgTable(
  "member_login_codes",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    /** Random id the browser keeps between "send code" and "enter code". */
    attemptKey: text("attempt_key").notNull(),
    codeHash: text("code_hash").notNull(),
    linkHash: text("link_hash"),
    /** "email" | "whatsapp" | "sms" */
    channel: text("channel").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("member_login_codes_attempt_uq").on(t.attemptKey), uniqueIndex("member_login_codes_link_uq").on(t.linkHash), index("member_login_codes_person_idx").on(t.personId)],
);

export type MemberChange = { field: string; from: string | null; to: string | null };

/** Changes a member asked for from the member app, waiting for the team to approve. */
export const memberChangeRequests = pgTable(
  "member_change_requests",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    changes: jsonb("changes").$type<MemberChange[]>().notNull(),
    note: text("note"),
    /** "pending" | "approved" | "rejected" */
    status: text("status").notNull().default("pending"),
    reviewedById: uuid("reviewed_by_id").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: ts("reviewed_at"),
    createdAt: createdAt(),
  },
  (t) => [index("member_change_requests_org_status_idx").on(t.organizationId, t.status, t.createdAt)],
);

/* ───────────────────────────── Serving (rotas) ───────────────────────────── */

/** A serving team: ushers, choir, media, children's church… */
export const serveTeams = pgTable(
  "serve_teams",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    description: text("description"),
    /** The team leader can schedule their own team. */
    leaderId: uuid("leader_id").references(() => users.id, { onDelete: "set null" }),
    position: integer("position").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("serve_teams_org_name_uq").on(t.organizationId, t.name)],
);

/** A place to fill on a team each service, e.g. "Sound desk" or "Door greeter" (needed = how many people). */
export const servePositions = pgTable(
  "serve_positions",
  {
    id: id(),
    organizationId: orgId(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => serveTeams.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    needed: integer("needed").notNull().default(1),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("serve_positions_team_idx").on(t.teamId, t.position)],
);

export const serveTeamMembers = pgTable(
  "serve_team_members",
  {
    organizationId: orgId(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => serveTeams.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    joinedAt: ts("joined_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.teamId, t.personId] }), index("serve_team_members_person_idx").on(t.personId)],
);

/** Dates a volunteer can't serve (travelling, exams…). Inclusive. */
export const serveBlockouts = pgTable(
  "serve_blockouts",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (t) => [index("serve_blockouts_person_idx").on(t.personId, t.startsOn)],
);

/**
 * Someone asked to serve in a position at one service on one date. They answer through the private
 * link in the request (`token`): pending → accepted or declined.
 */
export const serveAssignments = pgTable(
  "serve_assignments",
  {
    id: id(),
    organizationId: orgId(),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    positionId: uuid("position_id")
      .notNull()
      .references(() => servePositions.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    /** "pending" | "accepted" | "declined" */
    status: text("status").notNull().default("pending"),
    token: text("token").notNull(),
    /** Why they can't make it (optional, from them). */
    reply: text("reply"),
    respondedAt: ts("responded_at"),
    remindedAt: ts("reminded_at"),
    assignedById: uuid("assigned_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("serve_assignments_token_uq").on(t.token),
    uniqueIndex("serve_assignments_slot_person_uq").on(t.serviceId, t.date, t.positionId, t.personId),
    index("serve_assignments_org_date_idx").on(t.organizationId, t.date),
    index("serve_assignments_person_idx").on(t.personId, t.date),
  ],
);

/** One line in the order of service for a service on a date. */
export const servicePlanItems = pgTable(
  "service_plan_items",
  {
    id: id(),
    organizationId: orgId(),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    position: integer("position").notNull().default(0),
    /** song | prayer | reading | sermon | announcements | offering | other */
    kind: text("kind").notNull().default("other"),
    title: text("title").notNull(),
    minutes: integer("minutes"),
    /** Who leads it, as written (may not be in People). */
    leader: text("leader"),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("service_plan_items_service_date_idx").on(t.serviceId, t.date, t.position)],
);

/* ───────────────────────────── Households ───────────────────────────── */

export const households = pgTable(
  "households",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    address: text("address"),
    primaryContactId: uuid("primary_contact_id").references(() => people.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("households_org_name_idx").on(t.organizationId, t.name)],
);

export const householdMembers = pgTable(
  "household_members",
  {
    organizationId: orgId(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    role: householdRole("role").notNull().default("other"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.householdId, t.personId] }),
    // A person belongs to at most one household.
    uniqueIndex("household_members_person_uq").on(t.personId),
  ],
);

/* ────────────────────────────── Events ────────────────────────────── */

export const events = pgTable(
  "events",
  {
    id: id(),
    organizationId: orgId(),
    title: text("title").notNull(),
    description: text("description"),
    startsAt: ts("starts_at").notNull(),
    endsAt: ts("ends_at"),
    location: text("location"),
    /** Maximum places (registrants + their guests); null = unlimited. */
    capacity: integer("capacity"),
    isPublic: boolean("is_public").notNull().default(false),
    registrationOpen: boolean("registration_open").notNull().default(true),
    /** Ticket price per place (registrant and each guest), in minor units; null = free. Paid through the church's own Paystack. */
    priceMinor: integer("price_minor"),
    currency: text("currency").notNull().default("NGN"),
    /** When full, people can join a waiting list and are moved up as places free. */
    waitlist: boolean("waitlist").notNull().default(false),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("events_org_starts_idx").on(t.organizationId, t.startsAt)],
);

export const eventRegistrations = pgTable(
  "event_registrations",
  {
    id: id(),
    organizationId: orgId(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    status: eventRegistrationStatus("status").notNull().default("registered"),
    /** Extra people coming with the registrant. */
    guests: integer("guests").notNull().default(0),
    source: followUpSource("source").notNull().default("manual"),
    /** Shown on the ticket as a QR code and as text; the door team scans or types it to check in. */
    ticketCode: text("ticket_code"),
    /** A paid ticket waiting for payment keeps its place until then. */
    holdUntil: ts("hold_until"),
    paymentReference: text("payment_reference"),
    amountPaidMinor: integer("amount_paid_minor"),
    paidAt: ts("paid_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("event_registrations_event_person_uq").on(t.eventId, t.personId),
    uniqueIndex("event_registrations_ticket_uq").on(t.organizationId, t.ticketCode),
    uniqueIndex("event_registrations_payment_uq").on(t.paymentReference),
    index("event_registrations_person_idx").on(t.personId),
  ],
);

/* ────────────────────────────── Giving ────────────────────────────── */

export const funds = pgTable(
  "funds",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    description: text("description"),
    isActive: boolean("is_active").notNull().default(true),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("funds_org_name_uq").on(t.organizationId, t.name)],
);

export const donations = pgTable(
  "donations",
  {
    id: id(),
    organizationId: orgId(),
    /** Null for anonymous gifts and Sunday offering batches. */
    personId: uuid("person_id").references(() => people.id, { onDelete: "set null" }),
    fundId: uuid("fund_id")
      .notNull()
      .references(() => funds.id, { onDelete: "restrict" }),
    /** Amount in the currency's minor unit (kobo for NGN). */
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("NGN"),
    method: donationMethod("method").notNull().default("cash"),
    reference: text("reference"),
    receivedAt: date("received_at").notNull(),
    recordedById: uuid("recorded_by_id").references(() => users.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    index("donations_org_received_idx").on(t.organizationId, t.receivedAt),
    index("donations_person_idx").on(t.personId, t.receivedAt),
    index("donations_fund_idx").on(t.fundId),
  ],
);

/**
 * A gift started on the church's public give page and paid through the church's own Paystack.
 * It becomes a donation once Paystack confirms it (from the return page or the webhook, whichever
 * comes first; never twice).
 */
export const onlineGifts = pgTable(
  "online_gifts",
  {
    id: id(),
    organizationId: orgId(),
    reference: text("reference").notNull(),
    fundId: uuid("fund_id")
      .notNull()
      .references(() => funds.id, { onDelete: "restrict" }),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("NGN"),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    /** "pending" | "paid" | "failed" */
    status: text("status").notNull().default("pending"),
    /** Set when the giver matched exactly one person in People. */
    personId: uuid("person_id").references(() => people.id, { onDelete: "set null" }),
    donationId: uuid("donation_id").references(() => donations.id, { onDelete: "set null" }),
    paidAt: ts("paid_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("online_gifts_reference_uq").on(t.reference), index("online_gifts_org_idx").on(t.organizationId, t.createdAt)],
);

/* ──────────────────────────── Broadcasts ──────────────────────────── */

/** A one-to-many message. Individual deliveries are `messages` rows carrying `broadcast_id`. */
export const broadcasts = pgTable(
  "broadcasts",
  {
    id: id(),
    organizationId: orgId(),
    channel: messageChannel("channel").notNull(),
    name: text("name").notNull(),
    body: text("body").notNull(),
    subject: text("subject"),
    templateId: uuid("template_id").references(() => messageTemplates.id, { onDelete: "set null" }),
    /** Audience definition (statuses, tags, groups…), interpreted by the messaging service. */
    audience: jsonb("audience").$type<Record<string, unknown>>().notNull().default({}),
    status: broadcastStatus("status").notNull().default("draft"),
    totalCount: integer("total_count").notNull().default(0),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    sentAt: ts("sent_at"),
  },
  (t) => [index("broadcasts_org_created_idx").on(t.organizationId, t.createdAt)],
);

/* ─────────────────────────── Announcements ─────────────────────────── */

export const announcements = pgTable(
  "announcements",
  {
    id: id(),
    organizationId: orgId(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    imageFileId: uuid("image_file_id").references(() => files.id, { onDelete: "set null" }),
    linkUrl: text("link_url"),
    linkLabel: text("link_label"),
    /** Who on the KOIN team sees it in the app: everyone | leaders | none (members-only WhatsApp announcement). */
    teamAudience: text("team_audience").notNull().default("everyone"),
    important: boolean("important").notNull().default(false),
    pinned: boolean("pinned").notNull().default(false),
    /** Members' WhatsApp send, when there was one. Also makes the public announcement page available. */
    broadcastId: uuid("broadcast_id").references(() => broadcasts.id, { onDelete: "set null" }),
    isPublic: boolean("is_public").notNull().default(false),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("announcements_org_created_idx").on(t.organizationId, t.createdAt)],
);

export const announcementReads = pgTable(
  "announcement_reads",
  {
    organizationId: orgId(),
    announcementId: uuid("announcement_id")
      .notNull()
      .references(() => announcements.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    readAt: ts("read_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.announcementId, t.userId] }), index("announcement_reads_user_idx").on(t.userId)],
);

/**
 * Announcements from the KOIN team to every church (written in /platform).
 * Not tenant data, so no RLS: only platform admins write them, and each church
 * team member reads the ones meant for them.
 */
export const platformAnnouncements = pgTable(
  "platform_announcements",
  {
    id: id(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    linkUrl: text("link_url"),
    linkLabel: text("link_label"),
    /** "everyone" on every church team, or "leaders" (church owners and pastors). */
    audience: text("audience").notNull().default("everyone"),
    important: boolean("important").notNull().default(false),
    /** Stops showing after this time (for example a maintenance notice). */
    showUntil: ts("show_until"),
    emailedCount: integer("emailed_count"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [index("platform_announcements_created_idx").on(t.createdAt)],
);

export const platformAnnouncementReads = pgTable(
  "platform_announcement_reads",
  {
    announcementId: uuid("announcement_id")
      .notNull()
      .references(() => platformAnnouncements.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    readAt: ts("read_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.announcementId, t.userId] }), index("platform_announcement_reads_user_idx").on(t.userId)],
);

/** Tables protected by tenant RLS. Kept in one place so the RLS migration and tests agree. */
export const TENANT_TABLES = [
  "organization_settings",
  "roles",
  "role_permissions",
  "organization_memberships",
  "invitations",
  "files",
  "people",
  "attendance",
  "groups",
  "group_members",
  "follow_up_stages",
  "follow_ups",
  "follow_up_tasks",
  "automations",
  "scheduled_jobs",
  "care_cases",
  "care_notes",
  "discipleship_pathways",
  "discipleship_steps",
  "discipleship_sessions",
  "discipleship_participants",
  "discipleship_progress",
  "prayer_requests",
  "prayer_assignments",
  "prayer_logs",
  "message_templates",
  "messages",
  "integrations",
  "notifications",
  "notification_preferences",
  "activities",
  "audit_logs",
  "subscriptions",
  "services",
  "service_occurrences",
  "households",
  "household_members",
  "events",
  "event_registrations",
  "funds",
  "donations",
  "broadcasts",
  "announcements",
  "announcement_reads",
  "payments",
  "promo_redemptions",
  "custom_fields",
  "care_appointments",
  "online_gifts",
  "serve_teams",
  "serve_positions",
  "serve_team_members",
  "serve_blockouts",
  "serve_assignments",
  "service_plan_items",
  "member_accounts",
  "member_sessions",
  "member_login_codes",
  "member_change_requests",
] as const;
