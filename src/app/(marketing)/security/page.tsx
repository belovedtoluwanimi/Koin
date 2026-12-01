import type { Metadata } from "next";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";

export const metadata: Metadata = { title: "Security & privacy", description: "How KOIN protects pastoral care, prayer and people data." };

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
      "Passwords are hashed with scrypt. Session tokens are random and stored only as hashes; sessions can be revoked and are reset on password change.",
      "Email verification and password reset use single-use, expiring tokens. Sign-in, password reset and public forms are rate-limited.",
      "Integration credentials such as WhatsApp access tokens are encrypted at rest with AES-256-GCM and never sent to the browser.",
      "Strict security headers (CSP, frame denial, HSTS) are applied to every page.",
    ],
  },
];

export default function SecurityPage() {
  return (
    <>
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
    </>
  );
}
