# KOIN — Product gap analysis

*Audit of the KOIN code at commit 4d381cd, 7 December 2026. Read with [COMPETITIVE-INTELLIGENCE.md](COMPETITIVE-INTELLIGENCE.md) and [KOIN-PRODUCT-ROADMAP.md](KOIN-PRODUCT-ROADMAP.md).*

## How this was done

We read the code: the services in `src/server/services/`, the schema, the routes and the tests. We did not rely on the marketing pages. The claims that affect priorities were checked a second time by hand: WhatsApp opt-in, webhook signatures, follow-up scoping, the cron schedule and the hard-coded stage positions.

**Status labels used below:**

| Label | Meaning |
|---|---|
| **Complete** | Works end to end and is covered by tests. |
| **Partial** | Works, but important parts are missing. |
| **Placeholder** | A column, option or toggle exists, but nothing uses it. |
| **Missing** | Not built. |
| **Duplicate** | Built twice, in ways that disagree. |
| **Risk** | Works today but can fail, mislead or expose data. |

## Summary

**The core promise works and is tested end to end:** a visitor fills a connect card, gets a named follow-up person automatically, and moves through follow-up, care, prayer and discipleship. Roll-call, giving records, events and announcements also work. Tenant isolation is strong. Every church table has Postgres row-level security enabled and forced, and a test checks this.

**The most important gaps are not missing modules.** They are things that make what already exists less trustworthy:

1. **WhatsApp consent is not enforced.** Opt-in is collected everywhere but never checked before sending. There is no opt-out (no STOP handling, no unsubscribe link). This is a compliance and reputation risk, and Meta can restrict numbers that message people who didn't agree.
2. **The WhatsApp webhook accepts unsigned requests** when `WHATSAPP_APP_SECRET` isn't set. Anyone who knows the URL could fake delivery statuses or inbound messages.
3. **Background work runs once a day.** The Vercel cron runs at 06:00 UTC. Otherwise, jobs only run when someone happens to use the app. A message scheduled for 6pm can wait until the next morning. Jobs that crash while running are never retried.
4. **Some numbers silently become wrong.** The reports' return and connection rates, and one attention rule, assume follow-up stages sit at fixed positions. Churches can edit their stages, and when they do, these numbers are wrong without any warning.
5. **Two absence lists use different rules.** The Attendance page and the People attention view can disagree about who is absent.
6. **Some settings promise things that don't happen.** The WhatsApp notification toggle is saved, but nothing is ever sent by WhatsApp. Two notification types are never emitted.

**The biggest product gaps**, compared with competitors, are:
- automation (only one trigger is ever fired);
- structured follow-up outcomes and escalation;
- weekly house-fellowship reports;
- a member-facing experience;
- SMS;
- online giving into the church's own account;
- volunteers and service planning.

---

## 1. Strengths to protect

| Strength | Why it matters | Evidence |
|---|---|---|
| Every visitor and new member gets a named follow-up person | The heart of the product; most rivals leave assignment manual | `followup.ts` assigns to the least-busy worker; workflows tests |
| Follow-up volunteers see only their own people | Privacy and focus, the way Planning Center does it | `listJourney` / `listTasks` scope by `assignedToId` unless the user has `followup.assign` |
| Confidential care | Private notes need a separate permission; viewing them is audited; they're excluded from search and timelines | `care.ts`, `care.private_notes.viewed` audit |
| Prayer visibility levels enforced in SQL | Not only hidden in the interface | `prayerVisibility` |
| Tenant isolation | RLS enabled and forced on all 46 church tables, failing closed | `drizzle/0001_rls.sql`, tenancy tests |
| Working WhatsApp Cloud API | Falls back to an approved template outside the 24-hour window; statuses only move forward; inbound messages are de-duplicated | `integrations/whatsapp.ts`, webhook route |
| Account security | 2FA with backup codes, device list, new-device alerts, idle timeout, church-wide 2FA requirement | `security.ts`, security tests |
| Billing that handles real life | Paystack inline checkout, renewals, proration, grace period, idempotent webhooks | `billing.ts`, billing tests |
| Responsible church deletion | 30-day grace, owner only, cancellable, payment records kept | `church-deletion.ts` |
| Honest public presence | Consistent pricing, a user guide with videos, technical SEO | `/guide`, `/pricing` |
| Test coverage | 25 end-to-end specs, 7 integration files and 5 unit files | `tests/` |

---

## 2. Feature-by-feature status

### 2.1 Overview dashboard and attention list — Partial
- **Works:** key numbers (attendance trend, first-timers and 28-day return, group connection, follow-up funnel, care, prayer, giving) and a permission-scoped "needs attention" list with 11 kinds of item.
- **Gaps:**
  - Items can't be dismissed, snoozed or marked handled.
  - Dates use the database's UTC day, not the church's timezone.
  - `groups.drifting` flags every member of a group that never records attendance.
- **Risk:** `attention.ts:87` hard-codes stage position `< 2`.

### 2.2 Reports — Partial
- **Works:** 7, 30 or 90 days, with change versus the previous period, across follow-up, discipleship, care, prayer and people.
- **Gaps:**
  - No custom date range and no export.
  - No sections for attendance, giving, events or messaging.
  - No breakdown by group or leader.
- **Risk:** `reports.ts:79-80` compute return and connection rates from stage positions 4 and 5.
- **Duplicate:** the dashboard return rate is based on attendance; the report return rate is based on stage. Two "return rates" with different meanings.

### 2.3 People — Mostly complete
| Part | Status | Note |
|---|---|---|
| Core fields, households, timeline | Complete | — |
| CSV import (21 columns, classes and fellowships by name) and export | Complete | Exports are audited and safe from spreadsheet formulas |
| Photo | Placeholder | `photoFileId` column, no way to upload |
| Notes | Partial | One free-text field; no dated or multi-author notes |
| Duplicate detection | Partial / Duplicate | Written three times (import, visitor, public form); **none** when adding a person by hand; no merge tool |
| Search and filters | Partial | Status, tag and text only; no filter by group, ministry, age, gender or dates |
| Bulk actions | Missing | No bulk tag, status, assign, archive or message |
| Archive | Partial | Archive only; no restore or archived view |
| Custom fields, membership ID or QR card | Missing | — |

### 2.4 Visitor follow-up — Complete, with gaps
- **Works:** configurable stages, a board and a list, assignment and reassignment, tasks with method and due date, completion with an outcome and an optional next task, a one-time overdue notice, last contact date.
- **Gaps:**
  - Outcomes are free text, so there's nothing to count: "no answer", "reached", "wrong number".
  - No escalation beyond the single overdue notice.
  - No calling queue for a follow-up team.
- **Placeholder:** `cancelTask` exists in the service but has no button.

### 2.5 Absence — Duplicate
- **Rule 1 (Attendance page):** regulars present at enough earlier roll-calls, then absent from the last N services.
- **Rule 2 (People attention view):** no attendance of *any* kind for N weeks, within 180 days. The wording says "after attending regularly", but it doesn't check regularity.
- **Missing:**
  - Nobody records what was done about an absence. No task is created and no outcome is kept.
  - No message a leader approves before it is sent.

### 2.6 Attendance — Complete for services
- **Works:** recurring services, one record per date, usher headcount, roll-call by person with undo, mark a whole group present, group attendance.
- **Placeholder:** the `class` attendance kind is never written.
- **Missing:**
  - QR self check-in.
  - Offline counting.
  - Headcount approval.

### 2.7 Groups: Sunday school, house fellowships, small groups — Partial
- **Works:** leaders and assistants, meeting details, members, attendance, placement suggestions by area, oversight roles.
- **Missing:**
  - Weekly leader reports (attendance, visitors, notes, prayer points, offering).
  - A view of which groups haven't reported.
  - Zones or areas above groups.
  - Archiving a group.
- **Placeholder:** the `group.update` notification is never emitted.

### 2.8 Discipleship — Partial
- **Works:** pathways, ordered steps, mentors, progress, stall detection, "ready for discipleship".
- **Gaps:** sessions can only be created; there's no edit, delete, attendance or reminders.
- **Placeholder:** the `discipleship.reminder` notification is never emitted.
- **Risk:** removing a step from a pathway deletes every participant's progress on it, with no warning.

### 2.9 Pastoral care — Complete for cases
- **Works:** categories, priority, the full status flow, assignment, escalation, next action and due date, resolve and reopen, private notes with an audited view.
- **Missing:**
  - Appointments or a counselling calendar.
  - Care-plan templates.

### 2.10 Prayer — Partial
- **Works:** four visibility levels, the workflow, "I prayed" counts, and a public form with spam protection.
- **Gaps:**
  - "Community" visibility means every team member; there's no member prayer wall.
  - The person who asked is never told when their request is answered.

### 2.11 Automations — Partial
- **Works:** one automation, "welcome every new visitor": assign, send a template, create a task, notify.
- **Placeholder:**
  - The `prayer_created` and `care_created` triggers are never fired.
  - `delayHours` has no control in the interface.
  - The plan limits of 5, 25 or unlimited automations mean nothing when only one can exist.
- **Missing:**
  - Triggers for absence, birthdays, new converts and milestones.
  - Run history.
  - Protection against duplicate runs: a re-run job can send twice.

### 2.12 Messaging and WhatsApp — Partial, with risks
- **Works:**
  - Templates with variables.
  - Single and scheduled messages.
  - Full status tracking and retry.
  - WhatsApp Cloud with template fallback.
  - Tap-to-send for churches without WhatsApp Business.
  - Broadcasts by status, group, tag or ministry, up to 2,000 people.
- **Risk:**
  - Opt-in is not enforced, and there is no opt-out.
  - Webhook signatures are optional.
  - A broadcast checks plan limits for every recipient (about six queries each) inside one transaction. Hitting the limit part-way rolls back the whole broadcast.
  - The monthly WhatsApp count uses the UTC month.
- **Missing:**
  - SMS. The option is listed but always says "not connected".
  - Email delivery and bounce tracking.
  - A conversation view for replies.
  - A sender name per church.

### 2.13 Announcements — Complete
Church announcements (pictures, pinning, read tracking, optional WhatsApp, public page) and KOIN-wide announcements both work and are tested.

### 2.14 Events — Partial
- **Works:** capacity with a row lock, public registration that starts follow-up, staff check-in.
- **Missing:**
  - Paid tickets.
  - Waiting list.
  - QR check-in.
  - Reminders.
  - Repeating events.
  - Calendar export.
  - Custom questions.

### 2.15 Giving — Partial (records only)
- **Works:** funds, individual gifts, anonymous offering batches, filters, totals by currency, CSV export, access only with giving permissions.
- **Missing:**
  - Pledges and campaigns.
  - Statements and receipts.
  - Online giving.
  - Editing a gift (only deleting).
  - A default currency for the church.

### 2.16 KOIN billing — Complete
- **Gaps:**
  - There's no screen for setting a church's plan by hand.
  - The `/platform` console has no list of churches or support tools.

### 2.17 Branches — Missing
One person can belong to several churches. There is no parent organisation, branch hierarchy or combined reporting.

### 2.18 Member experience — Missing
Only team members have accounts. Members use public forms: connect card, prayer, events and announcements. The web-app manifest exists, but there's no service worker or offline support.

### 2.19 Volunteers, service planning, children's check-in, facilities, assets — Missing

### 2.20 Notifications — Partial
- **Works:** in-app and email notifications, with per-user preferences.
- **Placeholder:** the WhatsApp toggle is saved, but nothing is sent by WhatsApp. This promises something that doesn't happen.

### 2.21 Background jobs — Risk
- **How it runs:**
  - The cron runs daily at 06:00 UTC.
  - Between runs, jobs only process when an action "kicks" the worker, at most once a minute, 25 jobs at a time.
- **Problems:**
  - Jobs stuck in `running` after a crash are never recovered.
  - Rate limits, finished jobs, expired sessions and old notifications are never cleaned up.
- **Hosting limit:** Vercel's Hobby plan allows only daily crons, so the fix may need an external scheduler or Vercel Pro (see the roadmap).

### 2.22 Security — Strong, with three gaps
- **Strong:** RLS, permission checks on the server, 2FA, sessions, rate limits on authentication and public forms, magic-byte checks on uploads, a CSP, and same-origin checks.
- **Gaps:**
  1. The WhatsApp webhook signature is optional (above).
  2. The audit log can't be filtered or exported.
  3. The rate-limit IP comes from the first `x-forwarded-for` value. That's fine behind Vercel, but it can be spoofed anywhere else.
- **Technical debt:** files are stored in Postgres as bytes.

### 2.23 Language, currency and dates — Partial
- **Works:** church timezone and local phone formats.
- **Gaps:** English only; date formats are hard-coded.

---

## 3. Duplication to remove

| Duplicate | Where | Fix |
|---|---|---|
| Two absence rules | `attendance.ts sundayAbsentees` vs `attention.ts people.absent` | One rule, one service, used by both screens |
| Duplicate detection written three times | import, `createVisitor`, `registerPublic` (none on manual add) | One `findDuplicates()` used everywhere, including manual add |
| Two "return rates" | dashboard (attendance) vs reports (stage) | One definition, labelled clearly |
| `csvCell` copied | `people.ts`, `giving.ts` | Shared helper |

## 4. Interface problems

- **Error pages:** there's no site-wide error page and no 404 page outside the workspace shell.
- **Empty states:** missing on reports, admin and account pages.
- **Things that can't be undone:**
  - Archived people can't be restored.
  - A deleted pathway step takes progress with it.
  - A gift can't be edited, only deleted.
- **Settings that do nothing:** the WhatsApp notification toggle and the `delayHours` option.
- **No bulk actions** on people.

## 5. Technical debt, ranked by risk

| # | Item | Risk | Effort |
|---|---|---|---|
| 1 | WhatsApp opt-in not enforced; no opt-out | Compliance, number restriction | S |
| 2 | WhatsApp webhook signature optional | Forged statuses or messages | XS |
| 3 | Daily cron; stuck jobs never recovered; no idempotency key | Late or duplicate messages | M |
| 4 | Hard-coded stage positions (reports, attention, follow-up) | Wrong numbers | S |
| 5 | Broadcast limit checks: about 6 queries × 2,000 in one transaction | Slow, all-or-nothing broadcasts | S |
| 6 | Removing a pathway step deletes progress | Data loss | S |
| 7 | Two absence rules | Contradictory lists | S |
| 8 | No clean-up of old rows | Slow growth of tables | XS |
| 9 | Files stored in Postgres | Database size and cost | M (later) |
| 10 | Unused enum values, notification types and `cancelTask` | Confusion | XS |

## 6. Not tested today

- Group attendance recording.
- Discipleship sessions.
- The cron route itself.
- The WhatsApp webhook without a secret.
- Broadcasts near the plan limit.

## 7. Opportunities from competitors, matched to KOIN

| Opportunity | Seen at | Fit with KOIN | Roadmap |
|---|---|---|---|
| Structured call outcomes, calling queue, escalation | Ekklesia, Ranleti, Pushpay | Builds directly on follow-up tasks | P1 |
| Absence review queue with outcomes and leader-approved messages | Churchly, Discuva, Pushpay | Merges the duplicate absence rules into one useful screen | P1 |
| Automation studio with more triggers and run history | Planning Center, Tithely | Extends the existing engine and job queue | P1 |
| Weekly fellowship or cell reports from a phone | Ekklesia, Shaddai | House fellowships already exist | P1 |
| Light member web app (PWA) | Discuva, Churchly, Planning Center | Public pages exist; needs member sign-in | P2 |
| SMS fallback | most | The message status model already includes SMS | P2 |
| Online giving to the church's own Paystack | Discuva, ONYI, Churchly | Paystack client already exists | P2 |
| Volunteer rotas and service plans | Churchly, Planning Center | New module | P2 |
| Branch hierarchy | Ekklesia, Discuva, FlockOffice | Large change to tenancy | P2/P3 |
| Children's check-in | Planning Center, Churchly | Must meet a high safety standard | P3 |
