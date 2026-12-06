import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { CtaBand, Faq, type FaqItem } from "@/components/marketing/closing";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";

export const metadata: Metadata = pageMetadata({
  path: "/security",
  title: "Security & privacy",
  description:
    "How KOIN protects people, pastoral care, prayer and giving records: isolated church data, server-side permissions, two-step verification and audit logs.",
});

const SECTIONS: { title: string; points: string[] }[] = [
  {
    title: "Each church's data is isolated",
    points: [
      "Every church is a separate tenant. Every church-owned record carries its organization and is only ever queried within that organization.",
      "PostgreSQL Row-Level Security enforces this at the database itself: a session bound to one church cannot read or write another church's rows, and with no church bound, nothing is visible at all.",
      "Organization context is derived from your verified membership on the server — never from an ID sent by the browser. Changing an ID in a URL or request gets you nothing.",
    ],
  },
  {
    title: "Permissions are enforced on the server",
    points: [
      "Built-in roles plus granular permissions and custom roles. Administrators can grant or revoke individual permissions per team member.",
      "Every page, server action and API endpoint checks the signed-in user's membership and permission before touching data.",
      "People cannot grant permissions they don't hold, the Owner role cannot be edited away, and every church always keeps at least one owner.",
    ],
  },
  {
    title: "Sensitive information stays restricted",
    points: [
      "Private pastoral notes require a dedicated permission. Without it they are excluded from API responses, search results, exports and reports.",
      "Prayer requests can be private, for the prayer team, for the wider community, or anonymous. Anonymous requests hide the person's identity from everyone except prayer leaders.",
      "Care team members see the cases assigned to them; group leaders see their own groups.",
    ],
  },
  {
    title: "Accountability",
    points: [
      "An organization audit log records sign-ins, invitations, role and permission changes, exports, viewing of private pastoral notes, and settings changes.",
      "People exports are permission-gated, logged, and contain directory fields only — never care or prayer content.",
    ],
  },
  {
    title: "Accounts and credentials",
    points: [
      "Two-step verification with any authenticator app (Google Authenticator, Microsoft Authenticator, Authy and others), with one-time backup codes. Churches can require it for their leaders or for everyone.",
      "Everyone can see the devices they're signed in on and sign any of them out. A new device signing in triggers an email alert, and churches can sign people out automatically after a period of inactivity.",
      "Passwords are hashed with scrypt. Session tokens are random and stored only as hashes; sessions can be revoked and are reset on password change.",
      "Email verification and password reset use single-use, expiring tokens. Sign-in, password reset and public forms are rate-limited.",
      "Integration credentials such as WhatsApp access tokens are encrypted at rest with AES-256-GCM and never sent to the browser.",
      "Strict security headers (CSP, frame denial, HSTS) are applied to every page.",
    ],
  },
  {
    title: "Where your information lives",
    points: [
      "KOIN runs on Vercel and its database on Neon, both in Frankfurt, Germany, in the European Union, with providers that apply strong, audited security controls.",
      "Everything travels over HTTPS. Card payments are handled entirely by Paystack: KOIN never sees or stores card numbers.",
      "We follow the Nigeria Data Protection Act 2023. We never sell personal information, use it for advertising, or use your church's records to train AI models.",
    ],
  },
];

const linkCls = "font-medium text-emerald-700 hover:underline";

const FAQ: FaqItem[] = [
  {
    q: "Can another church see our people?",
    a: "No. Each church's records are separated in the database itself, so even a mistake in a screen or a request can't show one church another church's people.",
  },
  {
    q: "Who in our church can read pastoral notes and prayer requests?",
    a: "Only the people you choose. Private pastoral notes need their own permission, care team members see only the cases assigned to them, and each prayer request can be private, for the prayer team, for the church, or anonymous.",
  },
  {
    q: "Can the KOIN team read our church's records?",
    a: "We don't look at your church's records. If you ask us to help with something specific, we look only at what's needed to help, and access is limited to named people on the KOIN team.",
  },
  {
    q: "Who owns our information?",
    a: (
      <>
        Your church does. You can export your people directory at any time, and an owner can ask us to delete your church&apos;s workspace completely. See our{" "}
        <Link href="/privacy" className={linkCls}>Privacy policy</Link>.
      </>
    ),
  },
  {
    q: "Can we require two-step verification for our team?",
    a: "Yes. In Administration → Security, choose whether owners and administrators, or everyone, must use it. People who haven't set it up are asked to the next time they open KOIN. The same page lets you sign people out automatically after a period of inactivity, which helps on shared computers.",
  },
  {
    q: "What happens if someone on our team leaves?",
    a: "An administrator removes them in Team, and their access ends straight away. The audit log keeps a record of what they did while they had access.",
  },
  {
    q: "Is our information backed up?",
    a: "Yes. Our database provider keeps backups so information can be restored after an accident. When a church asks us to delete its workspace, the data also leaves the backups within 30 days.",
  },
  {
    q: "How do we report a security concern?",
    a: (
      <>
        Please <Link href="/contact" className={linkCls}>contact us</Link> straight away and choose &ldquo;Technical help&rdquo;. We treat security reports as our first priority.
      </>
    ),
  },
];

export default function SecurityPage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Security & privacy", path: "/security" }])} />
      <Container className="pt-16 pb-12 sm:pt-24">
        <Eyebrow>Security & privacy</Eyebrow>
        <Display as="h1" className="mt-6 max-w-4xl">
          Built for the most <em className="text-emerald-700">sensitive conversations</em> in your church.
        </Display>
        <Lede className="mt-6">
          Pastoral care, prayer and personal details deserve more than a hidden button. Here is exactly how KOIN protects them.
        </Lede>
      </Container>
      <Container className="pb-24">
        <div className="flex flex-col divide-y divide-sand-200 border-y border-sand-200">
          {SECTIONS.map((s, i) => (
            <section key={s.title} className="grid gap-6 py-10 lg:grid-cols-[80px_1fr_1.6fr] lg:gap-10">
              <p className="font-serif text-3xl text-sand-400">0{i + 1}</p>
              <h2 className="text-[22px] font-semibold tracking-tight">{s.title}</h2>
              <ul className="flex flex-col gap-4 text-[16px] leading-relaxed text-sand-700">
                {s.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Container>
      <section className="border-t border-sand-200 bg-sand-100/60">
        <Faq items={FAQ} title={<>Questions about <em className="text-emerald-700">trust and privacy.</em></>} />
      </section>
      <CtaBand
        title={<>Care with confidence. <em className="text-emerald-200">Protected by design.</em></>}
        body="Give your pastors and volunteers one safe place for the people they care for."
        secondary={{ href: "/privacy", label: "Read our Privacy policy" }}
      />
    </>
  );
}
