# KOIN — Competitive intelligence

*Researched 6 December 2026. Fourteen products, ten African and four international.*

## How to read this report

**Evidence labels.** Every competitor claim carries one of these:

| Label | Meaning |
|---|---|
| **Verified** | We saw it ourselves: a page that loads, a public price list returned by their own API, a published demo login. |
| **Advertised** | The company says it on its website, help centre, app listing or in its shipped front-end code. We did not see it working. |
| **Inferred** | Our reading of the evidence. The reason is given. |
| **Unverified** | We could not confirm it. |

**We did not log into any competitor's dashboard.** Nearly everything about the African products is **Advertised**. Searches found no independent reviews, press coverage or app-store listings for any of the ten. Treat their claimed customer numbers as unverified.

**How some sites were read.** Several sites build their pages with JavaScript only: Churchly, Ìjọwà, Ranleti and The Rehoboth. For those, we read the content embedded in the page code, their public JavaScript bundle, or their public pricing API. Each section says so.

**The KOIN comparison is in [§4](#4-feature-comparison-matrix).** It is based on an audit of the KOIN code, not on KOIN's marketing. The detail is in [KOIN-PRODUCT-GAP-ANALYSIS.md](KOIN-PRODUCT-GAP-ANALYSIS.md).

---

## 1. The market in one page

**Every African competitor sells the same promise: no first-timer falls through the cracks.** They differ in what they add on top:

| Product | What it adds |
|---|---|
| **Ekklesia** | A call-centre follow-up workflow, plus the cheapest headline prices. |
| **Churchly** | The broadest module list, offline attendance, and messages that a leader approves before they send. |
| **FlockOffice** | The most realistic model of a Nigerian Sunday: usher counts by door, offline in-service mode, two-person offering counts, and an HQ → zone → branch structure. |
| **Ìjọwà** | WhatsApp is the member app. Members join, give and mark attendance by chatting with a bot. |
| **Discuva** | Double-entry fund accounting, five payment gateways, and a branded member web app. |
| **ONYI** | Geofenced attendance, five messaging channels, and a tier for denominations. It is very early stage. |
| **Shepherd** | A narrow, sharp first-timer pipeline and GPS check-in for workers. |
| **Ranleti** | A very cheap tool where each leader shepherds 15–20 people. |
| **The Rehoboth** | A branded member app with media and publishing. It has the highest naira prices. |
| **Shaddai** | Argentinian, so not a direct competitor. It has the best tools for cell churches. |

**The international leaders are deeper but built for the US.** Planning Center, Tithely, Breeze (now part of Tithely) and Pushpay (formerly Church Community Builder) share these traits:

- **Prices:** all in US dollars.
- **Online giving:** none processes it in naira or through African payment providers.
- **SMS:** limited to the US or US/Canada at Planning Center and Tithely.
- **WhatsApp:** none advertises it.

Their strengths are well-proven design patterns: follow-up as cards with an owner at every step, rule-based lists that trigger automations, safe child check-in, and one member app that grows with what the church uses.

**Where KOIN stands.** KOIN already does the core promise well:

- Automatic assignment of a follow-up person to every visitor and new member.
- Overdue tracking and a journey board.
- WhatsApp Cloud API sending, with automatic fallback to an approved template.
- Pastoral care and prayer with confidentiality controls.
- Discipleship pathways and Sunday school or house fellowship placement.
- Naira billing through Paystack.

**Credibility is a gap across the African field.** We found:

- Prices that contradict themselves (Ekklesia, ONYI, Churchly, Discuva).
- Placeholder documentation links (Ekklesia) and help pages that redirect to a login (ONYI).
- A single pilot church (ONYI), and 21 live churches on Churchly's own homepage counter.

KOIN can win on trust: consistent public pricing, a real user guide (already live), clear privacy controls, and verifiable church references.

---

## 2. African competitors

### 2.1 Ekklesia — ekklesia.ng

**Positioning (Advertised).** "The complete church growth & member management platform built for African churches. Track every soul from first visit to discipleship." Based in Enugu.

**Main features (all Advertised):**
- **Visitors:** a QR self-registration form, then automatic assignment to a cell leader and an automatic follow-up task.
- **Follow-up:** a "Call centre" module with call scripts, an outcome log, completion rates, overdue alerts and escalation, and a measure of each follow-up officer's accountability.
- **Discipleship:** a timeline from Enrolled → Induction → Foundation Class → Deployment, with records of salvation, baptism and mentors.
- **Pastoral care:** confidential counselling, welfare requests, and home and hospital visits.
- **Cells:** cells and zones, with weekly cell reports going to the pastor.
- **Attendance:** QR self-check-in, and alerts after a member misses a set number of weeks.
- **Messaging:** SMS, WhatsApp and email through Termii.
- **Structure and data:** multi-branch, plus a denomination tier. Hosted in Nigeria.

**Pricing.**
- Homepage (Advertised): Test Drive ₦0 for 30 days, Harvest ₦7,500 a month, Kingdom ₦20,000 a month.
- Sign-up wizard (Verified, the page loads): **different** plans, at ₦3,000, ₦5,000 and ₦10,000 a month.

**Strengths.** The fullest picture of African follow-up culture: call scripts, officer accountability and escalation. Clear discipleship stage names.

**Weaknesses (evidence-based):**
- The two price lists conflict (Verified).
- Changelog, API Docs, Help and Tutorials links point to "#" (seen in the page code).
- The site claims "23 modules" but names 16.
- The claim of "500+ churches" is unverified.
- Inferred from all of the above: marketing is ahead of the product.

**Learn from it:**
- Call outcomes and call scripts in follow-up.
- Officer accountability.
- Named discipleship stages.

### 2.2 Discuva — discuva.org

**Positioning (Advertised).** "Know your church or community. Grow it." An admin portal plus a branded member app. New churches are checked by a person before they can start (Verified, page text).

**Main features (all Advertised):**
- **Follow-up:** a queue with each person's source and status (Pending, In progress, Completed). No assignment or automation is described.
- **Attendance:** self-check-in with optional distance verification against the venue, and a "Members not seen recently" list framed as "a signal for your team to review, not a judgement".
- **Finance:** fund accounting with a chart of accounts and journals where debits must equal credits. Online gifts settle into the church's **own** Paystack, Flutterwave, Korapay, Stripe or Monnify account.
- **Member app:** a progressive web app (PWA), installed from the browser.
- **Multi-branch:** separate data per church, with a stated principle that "a hierarchy should not be treated as blanket access."
- **Other:** worker leave requests, asset management, facility rental and a sermon archive.

**Pricing (Advertised).**
- Free: ₦0 with unlimited members.
- Pro: ₦50,000 a month **or** US$29 a month. These figures are very far apart. Inferred: either a mistake or deliberate regional pricing.

**Strengths.** A generous free plan, real fund accounting, a choice of five payment providers, and careful, pastoral wording.

**Weaknesses.**
- No WhatsApp (absent from the site).
- Follow-up is a simple queue.
- Demos are by request.

**Learn from it:**
- The church's own payment gateway, where the platform never holds the money.
- Non-judgemental wording about absence.
- A PWA for members.
- Hierarchy is not blanket access.

### 2.3 ONYI — onyi.name.ng

**Positioning (Advertised).** A "Church Relationship & Ministry Management Platform" by MicroManageIT. The site says it is in a live pilot with one Abuja church and that its quotes are "not attributed".

**Main features (all Advertised):**
- **Attendance:** QR check-in, with geofence and GPS checks for services and cells.
- **Absence:** automatic detection of absent members.
- **Members:** a self-service member portal.
- **Giving:** online through Paystack or Flutterwave, with receipts, yearly statements and pledge reminders.
- **Messaging:** SMS, email, in-app, push and WhatsApp. WhatsApp needs the church's own WhatsApp Business account.
- **Address:** a subdomain for each church.
- **Denominations:** a tier with single sign-on (SSO) and white-labelling.

**Pricing (Advertised).** ₦20,000, ₦65,000 or ₦150,000 a month, or a negotiated price for denominations. Every plan says "up to 1,000 members", which conflicts with the per-member rates also quoted.

**Weaknesses.**
- The most expensive in the group.
- Help and Tutorials redirect to an admin login (Verified).

**Learn from it:**
- Statements members can view themselves.
- Packaging for denominations.
- A referral programme for partners.

### 2.4 Shepherd — getshepherdapp.com

**Positioning (Advertised).** "Ministry management, built for Nigeria. The follow-up system your church has been missing… make follow-up impossible to fail." Built in Ibadan.

**Main features (all Advertised):**
- **Visitors:** register a first-timer in under a minute.
- **Follow-up:** each first-timer is assigned a named owner automatically ("no more 'somebody should call them'"), then moves along a pipeline from New to Converted. Owners log calls and WhatsApp messages by hand.
- **Workers:** check in by GPS plus a 4-digit code.
- **Privacy:** each department sees only its own data.
- **Bandwidth:** designed for low data use.

**Pricing.** Not published. A 60-day free trial. The login page publishes demo credentials (Verified that they are shown; we did not use them).

**Strengths.** Ruthless focus and very clear storytelling.

**Weaknesses.** Narrow: no giving, messaging, groups or branches.

**Learn from it:**
- Tell one story clearly: Register → Assign → Follow up.
- Offer a demo login with one click.

### 2.5 Churchly — churchly.ng

**How it was read.** The site renders only in the browser, so content came from the data embedded in the page code. The app's list of routes, also in that code, confirms the named modules exist.

**Positioning (Advertised).** "Every member accounted for. Every Service." By LucrativeTECH in Lagos. The live counters on its own homepage read **21 churches and 498 members** (Verified, values in the page data).

**Main features (all Advertised):**
- **People:** the phone number is the main identity, so records line up with WhatsApp lists. Households, departments with join requests, and segments.
- **Journey:** a drag-and-drop board from Visitor → New Convert → Member → Leader, with checklists per stage.
- **Absence follow-up:** "Churchly drafts a personal message for the right leader to review, edit and send. Nothing sends without a human approving it."
- **Attendance:** usher headcounts from phones, QR check-in, and an attendance list that keeps working offline.
- **Children:** check-in with guardians and pickup codes, even on the free plan.
- **Service planning:** run sheets and volunteer rotas.
- **Events:** paid tickets and QR check-in.
- **Giving:** settles into the church's own Paystack account.
- **Messaging:** Termii SMS paid from a prepaid wallet whose credit never expires. **WhatsApp is marked "coming soon"**, despite the "WhatsApp built in" headline (Verified inconsistency).
- **App:** a PWA (Verified: the site has a web-app manifest and a service worker).

**Pricing (Advertised).** Free; Starter ₦3,000 a month; Growth ₦16,000 a month; Mega ₦49,000 a month. Paying yearly saves 20%.

**Strengths.**
- The broadest module list in the group, with a transparent plan table that marks upcoming modules "Soon".
- A self-serve sandbox demo: pre-filled, reset every night, and nothing is really sent.

**Weaknesses.** WhatsApp is not live, many modules are "Soon", and real usage is small.

**Learn from it:**
- A leader approves each absence message before it sends.
- Offline attendance.
- A sandbox demo.
- Honest "Soon" labels.

### 2.6 Ìjọwà — ijowa.com

**How it was read.** The site renders only in JavaScript. Pricing and features came from its public JavaScript bundle, so feature claims are **Inferred**: the screens exist in the code, but we did not see them working.

**Positioning (Advertised).** "Church Management on WhatsApp." Members use KOIN-style church services through a WhatsApp bot. Admins use a web dashboard.

**Main features:**
- **Joining (Advertised):** members join a shared WhatsApp line with a church code, or scan a QR code.
- **Giving (Inferred):** "I want to pay my tithe of 20,000" in the chat. Payments use Paystack, and the platform takes 2% of wallet transactions.
- **Attendance (Inferred):** class attendance by scanning a poster, which opens WhatsApp with a message ready to send.
- **Budgets (Inferred):** department budgets go through approval chains, and an approved budget pays out automatically.
- **Analytics (Inferred):** an add-on at ₦36,000 a year that answers natural-language questions about church data.
- **Messaging (Advertised):** WhatsApp, SMS, email and Telegram.

**Pricing (Advertised).** Single branch: free. Multi-branch: ₦50,000 a year. A church's own dedicated WhatsApp number: ₦2,500,000 a year.

**Strengths.** Members have nothing to install. A generous free plan.

**Weaknesses.**
- Members depend on a shared third-party WhatsApp number unless the church pays ₦2.5M a year.
- Revenue relies on the 2% take from giving.
- The site is invisible to search engines that don't run JavaScript (Verified).

**Learn from it:**
- Let members act through WhatsApp: join, register, mark attendance.
- Poster QR codes that open WhatsApp.

### 2.7 FlockOffice — flockoffice.com

**Positioning (Advertised).** "Built by a pastor for pastors." It fits Nigerian churches with an HQ, zones, branches and units. Members do not log in.

**Main features (all Advertised):**
- **Visitors:** a welcome SMS the same day, and a named owner with a due date for each visitor.
- **New converts:** a 30-day pathway with automatic texts and a checklist.
- **Attendance:**
  - One permanent QR code per service.
  - Ushers count by door and section in "in-service mode", which works offline and syncs later.
  - Unit heads mark their own members.
  - A pastor approves the headcount.
- **Finance controls:** offering counts need two people to sign off. Finance entries can't be edited, only corrected by new entries. Anonymous giving is supported.
- **Pastoral care:** counselling sessions are private to the counsellor.
- **Roles:** Nigerian titles such as Resident Pastor, Head Usher, Follow-up Head and Account Officer.
- **Website builder:** a church website on its own domain.
- **Backups:** scheduled backup to Google Drive.

**Demo.** Advertised: a no-sign-up demo of a fictional Ikeja church with eight roles. Verified: the demo church's website loads.

**Pricing (Advertised).** Free up to 50 people, then ₦9,000 to ₦30,000 a month by number of people, or ₦120,000 a year.

**Weaknesses.** No member app, no online giving, and no independent presence anywhere.

**Learn from it:**
- Usher counts by door and section, offline.
- A pastor approves the headcount.
- Finance integrity controls.
- Role-play demo personas.

### 2.8 Ranleti — ranleti.com

**Positioning (Advertised).** "Never Lose Track of a Church Member Again."

**Main features (Advertised):**
- Members are split into groups of 15–20, each with a dedicated admin.
- Reminders go to those **leaders** by WhatsApp and SMS, not to members, until absent people are called.
- Calls are tracked.

**Pricing (Advertised).** ₦8,000 a month flat. Referrers earn ₦3,000 a month for life per referred church.

**Learn from it:**
- Nudge leaders repeatedly until a call is logged.
- A referral programme through pastors' networks.

### 2.9 The Rehoboth — therehoboth.co

**Positioning (Advertised).** One connected platform with a **branded member app** that churches configure themselves in an "App Designer". It targets the US and Nigeria.

**Main features (Advertised):**
- **Media and publishing:** sermons, livestream, radio, devotionals, a Bible reader and a website builder.
- **Prayer:** sensitive requests are restricted by role.
- **Branches:** each branch's staff see only that branch.
- **AI:** AI-drafted church content, paid for with credits.

**Pricing (Verified, from their public pricing API).** ₦15,000, ₦37,500 or ₦90,000 a month for 100, 500 or 2,000 members. The cheapest plan includes **20 SMS a month**.

**Weaknesses.** The highest naira prices, no WhatsApp, and no interactive demo (Verified: the demo page is an email link).

**Learn from it:**
- Churches control what their member app shows.
- Role-restricted sensitive prayer.

### 2.10 Shaddai — shaddai-app.com (Argentina, for comparison)

Not a Nigerian competitor: it prices in Argentine pesos (ARS) and US dollars, and has no SMS, WhatsApp or naira. We include it because its tools for **cell churches** are the best we found (all Advertised):

- **Weekly cell report from a phone in about a minute.** Drafts are saved on the phone until sent, and the offering stays pending until the treasury confirms it.
- **Traffic-light tracker** showing which cell reports have arrived.
- **Cell multiplication assistant:** proposes a split based on thresholds and where members live.
- **"Reach map":** suggests where to open a new cell.
- **Follow-up:** a Kanban board ("consolidation") with a contact log.
- **"Drift radar"** and a visitor-to-member funnel.
- **Children:** pickup codes and an alert when a regular child stops coming.
- **Demo:** a public demo with four roles.

---

## 3. International competitors

### 3.1 Planning Center — planningcenter.com

**Model (Advertised).** Separate products on one shared database of people. Each is priced by usage in US dollars, and each starts free:

- **People** is always free.
- **Check-Ins, Groups and Giving** run from $15 to $239 a month.
- **Services** is free for 5 team members.

Going over a limit doesn't interrupt service.

**Patterns worth learning** (Advertised, mostly from help-centre pages read through search excerpts):

- **Workflows.**
  - Each person gets a *card* that moves through *steps*, and every step has a default owner.
  - Cards can be reassigned or "pinned" to another person.
  - Steps can **snooze themselves**, for example "one-month follow-up" disappears and comes back in 30 days.
  - Since August 2026, steps can run actions themselves: send an email, set a field, create a task.
  - Steps can automatically skip people they don't apply to.
  - A "Workflows only" permission lets volunteers see only their own cards.
- **Lists plus automations.** Rule-based lists refresh themselves. Being added to or removed from a list, or submitting a form, can put someone into a workflow. The help pages admit some pitfalls: editing a list pauses its automations, and those automations don't re-run for people already on the list.
- **Check-Ins.**
  - A new 4-character code at every check-in, matching child and parent labels, and a barcode.
  - The child's location and details are hidden on the parent's label.
  - Allergies are shown prominently.
  - Pickup is checked against an authorised list, with a warning if someone isn't on it.
  - A label tears in half so two guardians can share one code.
  - Codes also appear in the parent's app.
  - Needs a connection of at least 5 Mbps. No offline mode is advertised.
- **Services:** an automatic volunteer scheduler that weighs when people last served, their preferences and their blockout dates.
- **Church Center app** (4.7★ from 8.7K ratings on the App Store): one free member app that shows only the products the church uses. Members edit their own profile and household and set privacy.

**Limits for African churches (Advertised).**
- Giving runs only through Stripe, in USD, CAD, AUD or NZD.
- Texting is US-only.
- No WhatsApp.

### 3.2 Tithely and Breeze — get.tithe.ly, breezechms.com

**Ownership.** Breeze is now "Tithely Church Management". Both products cost $72 a month, and All-Access costs $119 a month (Advertised).

**Patterns (Advertised):**
- **Automatic follow-ups:** for first-time attenders (checked daily) and for first-time givers.
- **Follow-up progression:** completing one follow-up creates the next.
- **Smart tags:** tags that fill themselves from profile filters.
- **Tithely app:** two-way push notifications and offline sermon downloads.

**Limits (Advertised).**
- SMS is limited to the US and Canada.
- None of the countries listed for online giving is in Africa.
- Emails generated by Breeze are English only.
- Breeze's check-in app has 3.1★ from 29 ratings, with reviews citing slowness and printer problems.

### 3.3 Pushpay (formerly Church Community Builder) — pushpay.com

**Model (Advertised).** Aimed at large and multi-site US churches. No published prices. Contracts of 1–3 years.

**Patterns:**
- **Process queues:** ordered pipelines for visitors, baptism and membership. Marking someone done can trigger the next step. (Exact behaviour Unverified, from church help pages.)
- **Insights and Nurture** (acquired April 2026, Advertised): a daily list of who needs attention, built from attendance, giving and serving drop-off. Calls, emails and texts are logged to the person's profile automatically.
- **Private notes and leadership hierarchy** on the top tier.
- **Separate staff app** (LEAD).

**Limits.** Third-party listings say it is available only in the US, Canada, Australia and New Zealand (Unverified). Multi-year contracts.

---

## 4. Feature comparison matrix

**Key.**

| Column | Values |
|---|---|
| **KOIN** | ✅ supported and working (verified in code and tests) · ◐ partly supported · ✗ not supported |
| **Seen at** | Competitors advertising it. Ek Ekklesia · Di Discuva · ON ONYI · Sh Shepherd · Ch Churchly · Ij Ìjọwà · FO FlockOffice · Ra Ranleti · Re Rehoboth · Sd Shaddai · PCO Planning Center · Ti Tithely/Breeze · PP Pushpay |
| **Priority** | From [the roadmap](KOIN-PRODUCT-ROADMAP.md) |

| Area | Feature | Seen at | KOIN | Priority | Opportunity for KOIN |
|---|---|---|---|---|---|
| Follow-up | Automatic named owner for each visitor | Ek Sh FO PCO | ✅ | — | Already ahead of most rivals: fewest-people assignment, also for new members. |
| Follow-up | Journey board or pipeline | Sh Ch Sd PCO PP | ✅ | — | Make it the centre of the sales story. |
| Follow-up | Overdue alerts | Ek FO | ✅ | — | — |
| Follow-up | Escalation to the leader when overdue | Ek | ◐ | P1 | The overdue list exists; add automatic escalation. |
| Follow-up | Call outcomes and contact attempts | Ek Ra PP | ◐ | P1 | Notes exist; add structured outcomes ("no answer", "reached", "wrong number"). |
| Follow-up | Workspace for a follow-up team (call centre) | Ek | ◐ | P1 | "My tasks" exists; add a focused calling queue. |
| Follow-up | Volunteers see only their own people | PCO Sh | ✅ | — | KOIN's follow-up team role does this. |
| Follow-up | Messages a leader approves before sending | Ch | ✗ | P1 | Fits "people-centred"; ties into absence flags. |
| Absence | Flag after N missed services | Ek ON Di Ch Ra | ◐ | P1 | KOIN has two absence lists with different rules; merge them into one review-and-act queue with outcomes. |
| Absence | "Who needs attention" daily list | PP Ij Sd | ✅ | — | KOIN's Overview attention list already does this. |
| Members | Households and families | most | ✅ | — | — |
| Members | Birthdays and anniversaries without a year | Ek ON FO | ✅ | — | — |
| Members | Membership ID, QR card or ID card | Ek FO Sd | ✗ | P2 | Cheap, popular in Nigeria. |
| Members | Members update their own profile | ON Ch PCO | ✗ | P2 | Part of a member app. |
| Members | CSV import with preview and duplicates | most | ✅ | — | Full-field import shipped. |
| Members | Custom fields | PCO | ✗ | P2 | — |
| Discipleship | Customisable pathways and stages | Ek Sd PP | ✅ | — | — |
| Discipleship | Mentors and sessions | Ek | ✅ | — | — |
| Groups | Cells and fellowships with placement | Ek Sd Ch | ✅ | — | Placement by area is a KOIN strength. |
| Groups | Weekly cell or fellowship report from a phone | Ek Sd | ✗ | P1 | High value for house-fellowship churches. |
| Groups | Cell multiplication assistant and reach map | Sd | ✗ | P3 | — |
| Attendance | Recording by service | all | ✅ | — | — |
| Attendance | QR self check-in | Ek ON Ch FO | ✗ | P2 | — |
| Attendance | Offline usher counting | Ch FO | ✗ | P2 | Real need in low-connectivity halls. |
| Attendance | Pastor approves the headcount | FO | ✗ | P3 | — |
| Care | Confidential cases and private notes | Ek FO PP Re | ✅ | — | KOIN's permission model is a strength. |
| Care | Counselling appointments | Ek FO Ij | ✗ | P2 | — |
| Prayer | Visibility levels and answered prayers | Ek Di Re | ✅ | — | — |
| Messaging | WhatsApp Cloud API (live) | Ek ON FO (Ch "soon") | ✅ | P0 fix | One of very few with working WhatsApp plus template fallback. But opt-in is collected and never enforced, and there is no opt-out: fix before promoting it. |
| Messaging | SMS | most | ✗ | P2 | Fallback for people without WhatsApp. |
| Messaging | Prepaid messaging credit | Ch Ij | ✗ | P3 | — |
| Messaging | Announcements with pictures | Re | ✅ | — | — |
| Automation | Visitor automation (assign, welcome, task) | FO Ch Ti | ✅ | — | — |
| Automation | General triggers → actions builder | Ek Ch PCO PP | ◐ | P1 | KOIN's engine runs one automation type; widen it to more triggers. |
| Automation | Run history, retries, no duplicates | PCO | ◐ | P1 | The job queue has retries; show history per automation. |
| Giving | Recording, funds and reports | most | ✅ | — | — |
| Giving | Online giving into the church's own account | Di ON Ch Ij | ✗ | P2 | Paystack is already integrated for billing. |
| Giving | Statements members view themselves | ON PCO | ✗ | P3 | — |
| Giving | Two-person counts, entries that can't be edited | FO | ✗ | P3 | — |
| Events | Registration and capacity | Ch Sd PCO | ✅ | — | — |
| Events | QR check-in and paid tickets | Ch | ✗ | P3 | — |
| Volunteers | Rotas, scheduling, leave requests | Ch Di Sd PCO | ✗ | P2 | — |
| Service planning | Run sheets and order of service | Ch Sd PCO | ✗ | P2 | — |
| Children | Secure check-in and pickup codes | Ch Ij Sd PCO Ti PP | ✗ | P3 | Must be done properly (PCO model). |
| Member app | PWA or app for members | Di Ch Re PCO Ti | ✗ | P2 | KOIN can already be installed to the home screen, but only for the team. |
| Member app | WhatsApp as the member channel | Ij | ◐ | P2 | KOIN already receives WhatsApp replies. |
| Multi-branch | Branches with headquarters reports | Ek Di ON FO Re | ◐ | P2 | Users can belong to several churches; there's no branch hierarchy yet. |
| Finance | Department budget requests and approvals | Ij Di | ✗ | P3 | — |
| Assets and facilities | Asset register, room bookings | Di FO Sd | ✗ | P3 | — |
| Trust | Public, consistent pricing | (most fail) | ✅ | — | Keep it. |
| Trust | Real help documentation | (most fail) | ✅ | — | The /guide with videos is ahead of the field. |
| Trust | Sandbox demo with role personas | Ch FO Sd Sh | ◐ | P2 | KOIN has demo data (seed), but no public sandbox. |
| Data | Hosting in Nigeria or Nigerian data protection | Ek ON | ✗ | — | Policy decision, not code. |

---

## 5. Opportunities for KOIN, ranked

1. **Own "nobody is missed", end to end, with accountability.** KOIN already assigns, tracks overdue work and shows the journey. Add:
   - call outcomes and a calling queue for follow-up teams;
   - escalation when work is overdue;
   - an **absence review queue** where a leader decides and records what happened.

   No African rival combines all of this with working WhatsApp.
2. **One automation studio for every moment, with honest run history.**
   - Triggers: first visit, missed services, birthday, new convert, prayer submitted, discipleship milestone.
   - Actions: assign, task, WhatsApp template, email, notify, escalate.
   - Each run is recorded, deduplicated and retried.

   Planning Center's design is the model. KOIN's job queue already provides the reliability underneath.
3. **Messages a person approves before they send**, for absence and pastoral moments. This is the people-centred version of automation, and it protects churches from embarrassing automated messages.
4. **House-fellowship and cell reporting from a phone.** Leaders file a weekly report (attendance, visitors, notes); coordinators see who hasn't reported. KOIN already has the fellowship structure and placement.
5. **A member experience that respects data costs.** A light installable web app (PWA) for announcements, events, prayer requests and profile updates, plus WhatsApp as a channel. Neither needs an app store.
6. **Trust as a feature.** Consistent pricing, the guide, a public sandbox with role personas, and privacy controls that say clearly who can see what.
7. **Later:** online giving into the church's own Paystack account, volunteer rotas and service plans, branch hierarchy for denominations, and children's check-in done to Planning Center's safety standard.

---

## 6. Sources

**African competitors**
- **Ekklesia:** https://ekklesia.ng/ and its pastor-registration page.
- **Discuva:** https://discuva.org/ and its sign-up page, plus feature pages /features/follow-up, /member-app, /attendance, /multi-branch and /church-finance.
- **ONYI:** https://onyi.name.ng/. Its /help and /tutorials both redirect to /admin/login.
- **Shepherd:** https://www.getshepherdapp.com/ and its /login?demo=true page.
- **Churchly:** https://churchly.ng/, /pricing and /faq, read through the data embedded in the page code.
- **Shaddai:** https://www.shaddai-app.com/en/ and its /features, /pricing, /compare and /llms.txt pages.
- **Ìjọwà:** https://www.ijowa.com/ and its public JavaScript bundle.
- **FlockOffice:** https://flockoffice.com/, /features, /pricing and /demo, and https://demo-church.flockoffice.com.
- **Ranleti:** https://ranleti.com/, read from the raw HTML.
- **The Rehoboth:** https://therehoboth.co/ and its features and documentation pages, plus https://api.therehoboth.co/v1/api/onboarding/plans.

**International competitors**
- **Planning Center:** https://www.planningcenter.com/ and its pricing, check-ins, groups, giving, services and church-center pages and changelog. Help-centre articles were read through search excerpts.
- **Tithely:** https://get.tithe.ly/ and its pricing, church-management and church-app pages and FAQs. Help-centre articles were read through search excerpts.
- **Breeze:** https://www.breezechms.com/ and its /pricing page. Support articles were read through search excerpts.
- **Pushpay:** https://pushpay.com/ and its pricing page, ChMS page and blog.
- **App Store listings:** Church Center and Breeze Check In.

Searches for third-party reviews, press and app-store listings found none for the ten African products.
