/**
 * The KOIN guide: step-by-step instructions for every role, with a video for each.
 * Wording follows the app's on-screen labels exactly ("Add person", "Placement"…),
 * so people can follow along. Videos live in public/guide (scripts/guide-videos).
 */

export type GuideStep = { title: string; detail?: string; list?: string[] };
export type GuideSection = {
  id: string;
  title: string;
  /** Who this is for, shown as a badge. */
  who: string;
  video?: string;
  intro: string;
  steps: GuideStep[];
  tips?: string[];
};
export type GuideGroup = { id: string; title: string; sections: GuideSection[] };

export const GUIDE: GuideGroup[] = [
  {
    id: "start",
    title: "Start here",
    sections: [
      {
        id: "getting-started",
        title: "Setting up your church",
        who: "Church owner",
        video: "getting-started",
        intro: "The person who creates the church on KOIN is its Owner. Setup takes about ten minutes, and you can change everything later.",
        steps: [
          {
            title: "Create your account",
            detail: "Go to the KOIN website and choose “Register your church”. Enter your name, work email and a password (at least 10 characters, with a number or symbol), then “Create account”. Open the email from KOIN and press “Confirm my email”.",
          },
          { title: "Create your church workspace", detail: "Type your church's name and press “Create workspace”. The setup guide opens." },
          {
            title: "Follow the setup guide",
            list: [
              "Tell us about your church: address, city, country, time zone, phone, email and website.",
              "Add your logo (optional): a square PNG or JPG works best.",
              "Your church at a glance: size and type.",
              "Invite your team (optional): add an email and a role for each person. You can do this later in Administration → Team.",
              "Choose your ministries: Worship, Children, Youth and so on. Add your own.",
              "Shape your follow-up journey: the steps a visitor goes through, from “New visitor” to “Member”, and how soon visitors should be contacted.",
              "Start a discipleship pathway (optional): one tap creates a Foundations pathway.",
            ],
          },
          { title: "Enter your dashboard", detail: "Press “Enter your dashboard”. The Overview shows what needs attention today." },
          {
            title: "Finish your settings",
            detail: "Open Administration → Church settings. Check your follow-up journey and download the QR codes for your connect card and prayer form under “Public forms & QR codes”. Then open Administration → Automations to check “Welcome every new visitor” (assign a follow-up person, send a welcome message, create a task).",
          },
          {
            title: "Set up your ministries' structure",
            detail: "Go to Groups and create your Sunday school classes and house fellowships (see “Sunday school” and “House fellowships” below). Then invite the people who lead them.",
          },
        ],
        tips: [
          "Deleting your church (owners only): Church settings → Danger zone → “Delete church…”. Download your people and giving first. The church closes at once for everyone and is erased after 30 days; until then the owner can cancel and everything comes back. Only want to stop paying? Move to the Free plan instead and keep everything.",
          "Print the connect card QR code and put it on every seat, the welcome desk and the screen at the end of service.",
          "Search anything from any page with Ctrl+K (⌘K on a Mac).",
        ],
      },
      {
        id: "team",
        title: "Inviting your team and choosing roles",
        who: "Owner and administrators",
        intro: "Everyone who serves gets their own sign-in, and their role decides what they can see. Members of the congregation don't need an account; they're in People.",
        steps: [
          { title: "Open Administration → Team and press “Invite someone”", detail: "Enter their email address, choose a role and press “Send invitation”. They get an email with a link. You can also copy the invitation link and send it on WhatsApp." },
          {
            title: "Choose the right role",
            list: [
              "Pastor: sees people, follow-up, care, prayer, discipleship, groups, reports, and posts announcements.",
              "Follow-Up Leader: leads the follow-up team and sees every visitor and new member.",
              "Follow-Up Team: calls and welcomes the people given to them. They see only their own people.",
              "Sunday School Superintendent: runs every Sunday school class and places members in classes.",
              "Sunday School Teacher: teaches one class: its members, attendance and messages.",
              "House Fellowship Coordinator: runs every house fellowship and places members by area.",
              "House Fellowship Leader: leads one fellowship: its members, attendance and messages.",
              "Care Team, Prayer Team, Discipleship Leader, Group Leader and Finance: their own area only.",
            ],
          },
          { title: "Change a role or permissions later", detail: "On the Team page, press “Role” next to someone to change it, or “Permissions” to give or take away a single permission. “Suspend” stops their access for a while; “Remove” takes them off the team." },
          { title: "Make your own roles", detail: "Administration → Roles & Permissions → “New role”. Name it and tick what it can do. You can only give permissions you have yourself." },
        ],
        tips: ["Give people the smallest role they need. It keeps pastoral and financial information private."],
      },
      {
        id: "structure",
        title: "How your church is organised in KOIN",
        who: "Everyone",
        intro: "KOIN follows the way churches work: leaders oversee a ministry, and team members serve under them. Every member belongs somewhere.",
        steps: [
          { title: "Follow-up", detail: "The Follow-Up Leader oversees the Follow-Up Team. Every new visitor and every new member is given a follow-up person automatically: the team member with the fewest people at that moment. The leader can reassign anyone." },
          { title: "Sunday school", detail: "The Sunday School Superintendent creates classes and appoints a teacher for each. Every member and regular attender should be in one class." },
          { title: "House fellowships", detail: "The House Fellowship Coordinator creates fellowships by area and appoints a leader for each. Every member and regular attender should be in one fellowship, ideally near where they live." },
          { title: "Placement keeps everyone placed", detail: "Groups → Placement lists everyone not yet in a class or fellowship. The Overview reminds the superintendent and coordinator until no one is left." },
        ],
      },
    ],
  },
  {
    id: "roles",
    title: "Guides for each role",
    sections: [
      {
        id: "follow-up-leader",
        title: "Follow-Up Leader",
        who: "Follow-Up Leader",
        video: "follow-up-leader",
        intro: "You make sure every visitor and new member is welcomed, and you lead the follow-up team.",
        steps: [
          { title: "Open Follow-Up", detail: "“Your follow-up team” at the top shows each team member and how many people they're caring for. The journey board below shows every visitor by step: New visitor, Contact required, Contacted, Responded, Returned, Connected, Discipleship, Member." },
          { title: "Let KOIN assign people", detail: "New people from the connect card, events or your team go automatically to the team member with the fewest. If anyone is still unassigned, press “Assign … unassigned”." },
          { title: "Add a visitor", detail: "Press “Add visitor”, fill in their name, phone and visit date, and leave “Who will follow up?” empty to let KOIN choose. Press “Add visitor”." },
          { title: "Watch Overdue", detail: "The Overdue tab lists follow-ups past their time. Press “Reassign” to give one to someone else, or “Reschedule” to set a new time." },
          { title: "Act on escalations", detail: "When a follow-up is still not done some hours after it was due (48 by default; change it in Church settings), KOIN tells you and lists it under the Escalated tab and on your dashboard. Reassign it or check in with the team member." },
          { title: "Write call scripts", detail: "Church settings → Call scripts: what to say at each stage. Your team sees it on their call list, with the person's name filled in." },
          { title: "Move people along the journey", detail: "Open a person and use the journey steps on their profile, or complete a task with “Move their journey to the next stage” ticked." },
          { title: "Check your results", detail: "The Team tab shows each team member's journeys, open and overdue tasks, and how their follow-ups went over the last 30 days. Reports shows visitors per week, how many were contacted, the return rate (first-time visitors who came back within four weeks) and the results for each team member." },
        ],
        tips: ["Meet your team weekly and look at the Team tab together.", "Switch on “Welcome every new visitor” in Administration → Automations so every visitor hears from you the same day."],
      },
      {
        id: "follow-up-team",
        title: "Follow-Up Team",
        who: "Follow-Up Team member",
        video: "follow-up-team",
        intro: "You call, message and visit the visitors and new members given to you. You'll get a notification each time someone new is yours.",
        steps: [
          { title: "Open Follow-Up → Call list", detail: "Everyone you need to reach today, one person at a time, with the most overdue first. You only see the people given to you." },
          { title: "Contact them", detail: "Press “Call” or “WhatsApp”. If your church has written a script for their stage, it's under “What to say”, with their name filled in." },
          { title: "Record what happened", detail: "Choose an answer in “What happened?” (for example “Spoke with them” or “No answer”), add a short note, and press “Save and next”. You can also press “Complete” on any task." },
          { title: "Couldn't reach them?", detail: "Choose “No answer” or “Left a voicemail”. KOIN puts a new try on your list for you; change “Try again” if another day suits better. Choose “Wrong number” if the number is wrong: the profile is flagged so someone can find the right one." },
          { title: "Can't follow someone up?", detail: "Press “Reschedule” and pick a new time, or tell your Follow-Up Leader so they can reassign them." },
        ],
        tips: ["Contact new visitors within 48 hours. That's when a call means the most.", "Your notes help the next person, so keep them short and kind."],
      },
      {
        id: "sunday-school",
        title: "Sunday School Superintendent",
        who: "Sunday School Superintendent",
        video: "sunday-school",
        intro: "You run Sunday school: the classes, their teachers, and making sure every member is in a class.",
        steps: [
          { title: "Create your classes", detail: "Groups → “New group”. Give the class a name (for example “Young Adults Class”), the day and time, and choose its Teacher. Press “Create group”." },
          { title: "Appoint teachers", detail: "Ask your administrator to give each teacher the Sunday School Teacher role, then choose them as the class Teacher. They'll see their class when they sign in." },
          { title: "Place every member", detail: "Groups → Placement shows members and regular attenders not yet in a class. Choose a class next to a name. It saves at once." },
          { title: "Place many at once", detail: "Tick several people (or “Select everyone”), choose the class in the bar that appears, and press “Place selected”." },
          { title: "Keep it complete", detail: "The Overview shows “… members aren't in a Sunday school class yet” until no one is left. Moving someone to a new class takes them out of the old one." },
        ],
      },
      {
        id: "house-fellowship",
        title: "House Fellowship Coordinator",
        who: "House Fellowship Coordinator",
        video: "house-fellowship",
        intro: "You oversee every house fellowship and make sure each member belongs to one near their home.",
        steps: [
          { title: "Create fellowships by area", detail: "Groups → “New group”. Name it (for example “Lekki Phase 1 House Fellowship”), and put the area in “Area / address”. Choose its Leader. Press “Create group”." },
          { title: "Place everyone by area", detail: "Groups → Placement. When people's area matches a fellowship, KOIN shows “Suggested: …”. Press “Place everyone by area” to place them all in one go." },
          { title: "Place the rest", detail: "Choose a fellowship next to each remaining name, or tick several and use “Place selected”." },
          { title: "Check the weekly reports", detail: "Groups → “Weekly reports” shows every fellowship for the week: Reported, Late or Missing. Press “Remind” to nudge a leader who hasn't reported. Use the arrows to look at earlier weeks. When a leader writes something under “Anything your coordinator should know?”, you're told straight away." },
          { title: "Ask for the area", detail: "The connect card asks “Area you live in”. For members already in KOIN, add it in their profile under “City / area”." },
        ],
      },
      {
        id: "class-leader",
        title: "Teachers and fellowship leaders",
        who: "Sunday School Teacher, House Fellowship Leader, Group Leader",
        video: "class-leader",
        intro: "You see only the class, fellowship or group you lead.",
        steps: [
          { title: "Open Groups and your class or fellowship", detail: "You'll see your members, how often each has come in the last eight weeks, and anyone who may be drifting." },
          { title: "Send your weekly report after every meeting", detail: "Open your group and press “Weekly report”. Tick who came, add any visitors with their phone number, testimonies, prayer points and the offering if you took one, then press “Send report”. It takes about two minutes. Visitors go straight to the follow-up team. If you lose your connection, what you typed is kept on your phone until you send it." },
          { title: "No meeting this week?", detail: "In the report, choose “No meeting” and say why. KOIN reminds you the day after your meeting day if no report has arrived." },
          { title: "Stay in touch", detail: "Tap the WhatsApp icon next to a member to message them." },
          { title: "When a member stops coming", detail: "KOIN tells you when someone in your group hasn't been seen for a few weeks, and the Overview shows them under “Attention needed”. Open it to see a message drafted for you. Check it, change anything you like, and press “Approve and send”. Nothing is sent until you do. If you called or visited instead, press “Reached out” and add a note." },
          { title: "New members", detail: "Your superintendent or coordinator adds and moves members, so tell them about anyone new." },
        ],
      },
      {
        id: "pastor",
        title: "Pastors",
        who: "Pastor",
        video: "pastor",
        intro: "You see the whole church: how people are growing, and who needs care.",
        steps: [
          { title: "Start each day on the Overview", detail: "“This week” and “Church at a glance” show the numbers; “Attention needed” shows people who missed Sundays, overdue follow-ups and urgent care. Press “Handled” once you've dealt with an item (it comes back if something new turns up), or “Snooze” to set it aside for a week. Items you set aside are listed underneath, with “Bring back”." },
          { title: "Open any person", detail: "A profile shows their follow-up journey, Sunday school class and house fellowship, household, giving (if you can see it), care, prayer and every activity." },
          { title: "Post announcements", detail: "See Announcements below." },
          { title: "Check on people not seen lately", detail: "People → “Not seen lately” lists everyone who usually comes but hasn't been seen for a few weeks. Each person goes to their group leader, else their own leader or follow-up person, else a pastor. Use “All open” and “Unassigned” to check nobody is left out, tick people to give them to someone, and “Resolve” or “Dismiss” with a note when it's handled. People who come back are resolved automatically." },
          { title: "Use Reports in leaders' meetings", detail: "Pick 7, 30 or 90 days, 12 months, or your own dates. You see trends in follow-up, people, discipleship, care and prayer, then breakdowns by service, group, follow-up worker and absence review. Each section downloads as a CSV file for a spreadsheet." },
        ],
      },
      {
        id: "care",
        title: "Care Team",
        who: "Care Team, Pastor",
        video: "care",
        intro: "Care keeps track of people going through hard times, with confidential notes.",
        steps: [
          { title: "Open a case", detail: "Care → “Open care case”. Choose the person, write a short respectful summary in “What's going on?”, then choose Category, Priority, “Next action”, “By when” and who to assign. Press “Open care case”." },
          { title: "Keep notes private", detail: "The first note is private by default (“Keep this note private”). Only people allowed to read pastoral notes can see private notes." },
          { title: "Update the case", detail: "Add an update after each visit or call. Change the status (Open, Assigned, In progress, Waiting) and the next action." },
          { title: "Book a counselling appointment", detail: "On the case, under Appointments, press “Book appointment”: when, how long, in person, by phone or by video call, where (or the link), and the counsellor. The counsellor is told, and they and the case's carer get a reminder the day before. “Remind them” opens WhatsApp with a short reminder for the person that doesn't say why you're meeting." },
          { title: "After the appointment", detail: "Press “It happened” or “They didn't come”, then add a note about how it went. “Change” moves an upcoming appointment (KOIN won't double-book a counsellor) and “Cancel” calls it off. Care → “Appointments” lists what's coming up for the whole care team; “My appointments” shows just yours." },
          { title: "Escalate or resolve", detail: "“Escalate” sends a serious case to a pastor and marks it high priority. “Resolve” closes it with how it was resolved; “Reopen” brings it back." },
        ],
        tips: ["Care Team members see only cases given to them, or where they're booked as the counsellor.", "Appointments are as private as the case: only the care team can see them."],
      },
      {
        id: "prayer",
        title: "Prayer Team",
        who: "Prayer Team",
        video: "prayer",
        intro: "Prayer requests from the website, the connect card and the team all arrive in Prayer.",
        steps: [
          { title: "Pray and press “I prayed”", detail: "Each request shows who has prayed. Use the tabs Open, Assigned to me and Answered prayers." },
          { title: "Add a request", detail: "Press “New request”, write it, choose who it's for, the category and urgency, and who can see it: “Private — leaders only”, “Prayer team” or “Church community”." },
          { title: "Answered prayers", detail: "In the “…” menu choose “Mark answered” and add the testimony." },
        ],
        tips: ["Private requests are never shown in notifications, only their category."],
      },
      {
        id: "discipleship",
        title: "Discipleship Leader",
        who: "Discipleship Leader",
        video: "discipleship",
        intro: "Pathways are the steps you want everyone to take, like Foundations, Baptism class or Membership.",
        steps: [
          { title: "Create a pathway", detail: "Discipleship → “New pathway”. Add each step, with an optional resource link and assignment. Press “Create pathway”." },
          { title: "Enrol people", detail: "Open the pathway, press “Enrol people”, choose who's starting and their mentor, then “Enrol”." },
          { title: "Record progress", detail: "In Participants, tap a step to mark it completed." },
          { title: "Schedule classes", detail: "“Schedule class”: title, when, where, leader and (optionally) the step it covers. The leader and the mentors of everyone on the pathway get a reminder the day before." },
          { title: "Take class attendance", detail: "Open the class from “Classes” on the pathway and tap each person who came. It counts as being seen, just like Sunday. If the class covers a step, press “Record … for everyone present” to tick that step for them all." },
          { title: "Change or cancel a class", detail: "On the class, press “Edit” to change the details (a new time sends a new reminder), or “Delete” to remove it." },
          { title: "Encourage", detail: "“May need encouragement” lists people with no step for a while. Give them a call." },
        ],
      },
      {
        id: "finance",
        title: "Finance",
        who: "Finance",
        video: "giving",
        intro: "Giving records tithes, offerings and gifts. Only people with the giving permissions can see it.",
        steps: [
          { title: "Record a gift", detail: "Giving → “Record gift”: the giver (leave empty for anonymous), fund, amount, method, date and reference. Press “Record gift”." },
          { title: "Record a Sunday offering", detail: "“Sunday offering”: the service date and the totals for each fund." },
          { title: "Manage funds", detail: "Add funds like Building or Missions with “Add fund”." },
          { title: "Export", detail: "Filter by fund, method and dates, then “Export” to download a spreadsheet." },
          { title: "Take gifts online (Growth plan and above)", detail: "Administration → Integrations → Online giving. Paste your church's Paystack secret key (try a sk_test_ key first) and press “Verify & connect Paystack”. Then copy the webhook URL into Paystack → Settings → API Keys & Webhooks. The money goes straight to your church's Paystack account; KOIN never holds it." },
          { title: "Share the give page", detail: "Your give page is your church's public page plus /give. Its link and QR code are under Church settings → Public links. Givers choose an active fund, pay on Paystack, and get a thank-you receipt by email." },
          { title: "Online gifts in Giving", detail: "Each online gift is checked with Paystack, then recorded once with the method “Online (Paystack)”. When the giver's email (or phone) matches exactly one person, it goes on their profile; otherwise their name and contact are in the note." },
          { title: "Yearly statements", detail: "On a person's profile, Giving → “Statement” (or Giving → filter by that person → “Giving statement”). Choose the year and press “Print or save as PDF”." },
        ],
      },
    ],
  },
  {
    id: "everyday",
    title: "Everyday tasks",
    sections: [
      {
        id: "connect-card",
        title: "Connect card and QR codes",
        who: "Everyone",
        video: "connect-card",
        intro: "Your connect card is how first-time visitors tell you they came. It works on any phone, with no app to download.",
        steps: [
          { title: "Share it", detail: "Administration → Church settings → “Public forms & QR codes”. Download the QR code (SVG) for printing, or copy the link to share." },
          { title: "What visitors fill in", detail: "Name, phone (WhatsApp), email, how they heard about you, whether they'd like contact or a small group, and optionally their birthday (the year is optional), gender, marital status, wedding anniversary, area and address. They can add a prayer request." },
          { title: "What happens next", detail: "They appear on Follow-Up with a follow-up person assigned, follow-up leaders are notified, and the welcome message goes out if the automation is on. A prayer request goes to the prayer team." },
        ],
      },
      {
        id: "announcements",
        title: "Announcements",
        who: "Owners, pastors and anyone allowed to post",
        video: "announcements",
        intro: "Tell your whole team at once, and send the same announcement to members on WhatsApp with a picture.",
        steps: [
          { title: "Write it", detail: "Announcements → “New announcement”. Add a title and your message. *bold* and _italic_ work, as on WhatsApp, and links become clickable." },
          { title: "Add a picture or flyer", detail: "JPG or PNG, up to 3 MB. Add a button with a link if you like (for example “Register”)." },
          { title: "Choose who on the team sees it", detail: "Everyone on the team, leaders only, or no one on the team (members only). Tick “Mark as important” or “Pin to the top” if needed." },
          { title: "Send it to members on WhatsApp", detail: "Tick “Also send it to members on WhatsApp”. Choose members, regular attenders, visitors, one Sunday school class, house fellowship or group, or a tag. KOIN shows how many people will get it, and a preview." },
          { title: "Post", detail: "With WhatsApp Business connected, it's sent automatically with the picture. Without it, you get a list: tap each name to send from your phone. Each announcement also gets a page on your church's public site, so the picture opens for anyone who taps the link." },
          { title: "See who's read it", detail: "On the Announcements page, “Seen by … of …” shows how many of your team have read it, and “WhatsApp: … sent” shows the delivery." },
        ],
      },
      {
        id: "people",
        title: "People: adding, importing and profiles",
        who: "Anyone who can add people",
        video: "people",
        intro: "People is your church directory: visitors, regular attenders, members and inactive.",
        steps: [
          { title: "Add someone", detail: "People → “Add person”. Name, phone (local numbers like 0803 123 4567 are fine), email and status. A new member is given a follow-up person automatically. If they look like someone already in KOIN (same phone, email or name), you're shown who first." },
          { title: "Add their details", detail: "Use “Edit” on their profile: date of birth (the year is optional), wedding anniversary, gender, marital status, address, area, tags and ministries." },
          { title: "Add a photo", detail: "On their profile, tap the picture (the camera button) → “Choose a photo” → “Save photo”. Phone photos are shrunk for you. Only your church team can see photos." },
          { title: "Place them", detail: "On the profile, choose their Sunday school class and house fellowship." },
          { title: "Membership numbers", detail: "Church settings → Membership numbers: choose a prefix (for example GCC-) and where to start counting. With “Number new members automatically” on, anyone who becomes a member gets the next number. “Number current members” numbers everyone already a member, in the order they joined. You can also type a number by hand under “Edit”, and search People by it." },
          { title: "Your own profile fields", detail: "Church settings → Profile fields → “Add field” for anything KOIN doesn't ask, such as “Baptised?” (yes / no), “Department” (choice from a list), “Title” (text) or “Water baptism date” (date). They appear under “More about them” when you edit someone, on the profile, in “More filters” on People, and as columns in the export and import. Hiding a field keeps the answers already entered." },
          { title: "Import from a spreadsheet", detail: "People → “Import”. Choose a CSV file with first_name, last_name, email, phone, status, date_of_birth and city. Press “Preview import”, check the results, then “Import”. People already in KOIN are skipped." },
          { title: "Find people", detail: "Open “More filters” to narrow the list by group (or not in any group), ministry, tag, age, gender, first-visit and membership dates, or one of your own profile fields." },
          { title: "Change many people at once", detail: "Tick people in the list, or “Select all” to take everyone matching your filters. Then add or remove a tag, change status, assign a leader, add to a group or archive. Up to 500 at a time, and every change is recorded." },
          { title: "Merge duplicates", detail: "When a profile looks like someone else's, KOIN shows “This might be the same person”. Press “Compare and merge”, choose which record to keep, and press “Merge records”. Attendance, groups, gifts, follow-up, care, prayer and messages all move across." },
          { title: "Undo an archive", detail: "People → “Archived” lists everyone archived. Press “Restore” to bring someone back." },
          { title: "Export", detail: "“Export” downloads everyone as a CSV (for those allowed). With filters on, it downloads just the people shown." },
        ],
      },
      {
        id: "attendance",
        title: "Sunday attendance",
        who: "Anyone who takes attendance",
        video: "attendance",
        intro: "Count who came, and notice who's missing.",
        steps: [
          { title: "Add your services once", detail: "Attendance → “Add service”: name, day and start time (for example “First Service, Sunday, 8:00”)." },
          { title: "Take the roll-call", detail: "Tap the service under “Take attendance”. Type a name or phone number and tap people to mark them present." },
          { title: "Let people check themselves in", detail: "On the service, press “Open self check-in” and put the QR code on the screen or at the door (or “Download QR” to print it). Members type their phone number; a family sharing one number ticks who's here. First-timers fill in a short form and their follow-up starts. It closes at midnight, or press “Close check-in” sooner. Public forms must be turned on in Settings." },
          { title: "Or record a headcount", detail: "Men, women, children and first-timers, then “Save headcount”." },
          { title: "See who's missing", detail: "“Not seen lately” lists people who usually come but haven't been at a service, group or event for a few weeks. Each one goes to a leader with a message drafted to check and send." },
        ],
      },
      {
        id: "events",
        title: "Events",
        who: "Anyone who manages events",
        video: "events",
        intro: "Let people register for conferences, outings and classes, and check them in on the day.",
        steps: [
          { title: "Create the event", detail: "Events → “New event”: title, start and end, location, capacity and description. Leave “Show on the church's public page” and “Registration is open” ticked for online registration." },
          { title: "Share the link", detail: "On the event page, “Copy link” and share it on WhatsApp or social media." },
          { title: "Check people in", detail: "On the day, press “Check in” next to each person as they arrive. “Register someone” adds people at the door." },
        ],
      },
      {
        id: "serving",
        title: "Serving rotas",
        who: "Pastors, administrators and team leaders",
        intro: "Plan who serves at each service (ushers, choir, media, children's church), let volunteers answer from their phone, and plan the order of service.",
        steps: [
          { title: "Set up your teams", detail: "Serving → Teams → “New team”. Choose a team leader if you like: with the “View rotas” permission, they can schedule their own team." },
          { title: "Add positions and people", detail: "On each team, add the positions to fill every service (e.g. Door greeter × 2) and search for the people on the team." },
          { title: "Ask someone to serve", detail: "Serving → Rota shows the next eight weeks of services. Open one, choose a person under a position and press “Ask”. They get a WhatsApp message (or SMS or email) with a link to say yes or no. People who are away or already serving that day are greyed out." },
          { title: "When someone can't make it", detail: "You (and the team leader) get a notification, so you can ask someone else. Their answer shows on the rota as Confirmed, Waiting or Can't make it." },
          { title: "Dates away", detail: "Volunteers add the dates they're away from their link. You can add them too, on their profile under Serving." },
          { title: "Reminders", detail: "Two days before, everyone on the rota who hasn't said no gets a reminder." },
          { title: "Order of service", detail: "On the same page, “Add item” for each song, reading, prayer and the sermon, with minutes and who leads it. “Copy the last one” starts from last week's. “Print or save as PDF” prints the rota and the order." },
        ],
      },
      {
        id: "messages",
        title: "Messages and WhatsApp",
        who: "Anyone who sends messages",
        video: "messages",
        intro: "Send WhatsApp messages to one person or many, and keep a record of every conversation.",
        steps: [
          { title: "Message one person", detail: "On their profile, write in the message box or pick a template, then “Open in WhatsApp” (or “Send automatically” with WhatsApp Business)." },
          { title: "Templates", detail: "Messages → Templates → “New template”. {{first_name}}, {{last_name}} and {{church_name}} are filled in for each person." },
          { title: "Broadcasts", detail: "Messages → Broadcasts → “New broadcast”. Choose who should receive it and write the message." },
          { title: "Connect WhatsApp Business", detail: "Administration → Integrations → WhatsApp. Follow the five steps, then “Verify & connect”. After that, messages, broadcasts and announcements send automatically, and replies come back into KOIN." },
          { title: "Ask before you message", detail: "KOIN only sends WhatsApp messages to people who agreed to them. Tick “Happy to receive WhatsApp messages” on their profile once they've said yes (the connect card asks them for you). Broadcasts leave out everyone else and tell you how many." },
          { title: "When someone replies STOP", detail: "They get no more WhatsApp messages from KOIN, and their profile says so. Only they can turn messages back on, by replying START. Every church email has an unsubscribe link too." },
          { title: "Connect SMS (Growth plan and above)", detail: "Administration → Integrations → SMS. Paste your church's Termii API key and your approved sender ID, then “Verify & connect SMS” and send yourself a test. Termii bills you for each SMS from your own Termii balance." },
          { title: "Send an SMS", detail: "On a profile, choose “SMS” as the channel. Only people who agreed get SMS: tick “Happy to receive SMS” when you edit them (or put sms_opt_in = yes in an import)." },
          { title: "SMS when WhatsApp can't reach them", detail: "With “Use SMS when WhatsApp can't reach someone” on, a short message (up to 3 SMS) goes by SMS to people who agreed to SMS but not WhatsApp, or when a WhatsApp message fails. Broadcasts show how many will get it by SMS. Nobody who replied STOP gets an SMS instead." },
        ],
        tips: ["If a message says “not sent”, open it to see why: no permission, no number, or the channel not connected.", "SMS used this month is on the Billing page."],
      },
      {
        id: "security",
        title: "Your account, notifications and security",
        who: "Everyone",
        video: "security",
        intro: "Keep your account safe and choose how KOIN tells you about things.",
        steps: [
          { title: "Turn on two-step verification", detail: "Account menu → Security → “Set up two-step verification”. Scan the QR code with an authenticator app, enter the 6-digit code, and save your backup codes somewhere safe." },
          { title: "Check your devices", detail: "Security lists where you're signed in. Sign out of any device you don't recognise." },
          { title: "Choose notifications", detail: "Account menu → “Notification settings”. Choose In-app or Email for each kind, then “Save preferences”." },
          { title: "Get alerts on your phone or computer", detail: "Press “Turn on” on the Overview card (or Account → Notifications → “Turn on for this device”) and allow notifications. Alerts then appear in your phone's notification shade or your computer's notification centre, even when KOIN is closed. Do it once on each device you use. On iPhone, first add KOIN to your Home Screen (Share → Add to Home Screen) and open it from there. Care alerts never show names on the lock screen." },
          { title: "Get alerts on WhatsApp", detail: "When your church has connected WhatsApp Business, enter “Your WhatsApp number” and press “Save number”, then “Send me a test”. A WhatsApp column appears for things that need you: new visitors, follow-ups and prayer requests given to you, overdue follow-ups, care cases and people not seen lately. Care alerts never include names. Tip: send the church's number a quick “hi” so alerts arrive even without an approved template." },
          { title: "For administrators", detail: "Administration → Security can require two-step verification for leaders or everyone, and sign people out after a period without activity." },
        ],
      },
    ],
  },
];

export const ALL_SECTIONS = GUIDE.flatMap((g) => g.sections);
