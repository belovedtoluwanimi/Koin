import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { CompanyLine, LegalPage } from "@/components/marketing/legal";
import { COMPANY } from "@/lib/company";

export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  title: "Privacy policy",
  description:
    "What KOIN collects, why, who processes it, and your rights.",
});

export default function PrivacyPage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Privacy policy", path: "/privacy" }])} />
      <LegalPage
      eyebrow="Privacy policy"
      title={
        <>
          Pastoral information is <em className="text-emerald-700">sacred.</em>
        </>
      }
      lede="This policy explains what KOIN collects, why, who helps us process it, and the rights you and your church members have, in line with the Nigeria Data Protection Act 2023."
      sections={[
        {
          title: "Two kinds of information",
          body: [
            <>
              <strong>Your church&apos;s records</strong>: people, visitors, follow-up, care notes, prayer requests, groups, attendance, giving and messages. Your church
              decides what is recorded and why, so your church is the data controller. <CompanyLine /> processes it only on your church&apos;s instructions, to run KOIN.
            </>,
            <>
              <strong>Account and billing information</strong>: the names and emails of team members who sign in, sign-in records, and payment records. For
              these, {COMPANY.name} is the data controller.
            </>,
          ],
        },
        {
          title: "What we use it for",
          body: [
            "To provide KOIN: storing and showing your church's records to the people your church allows, sending the emails and WhatsApp messages your church asks us to send, taking payments and keeping the service secure.",
            "We do not sell personal information, use it for advertising, or use your church's records to train anyone's AI models.",
          ],
        },
        {
          title: "Who helps us (sub-processors)",
          body: [
            "Vercel (hosting, in Frankfurt, Germany) and Neon (database, in Frankfurt, Germany) store and run KOIN. Paystack processes payments; we never see or store full card numbers. Our email provider sends account and notification emails.",
            "If your church connects its own WhatsApp Business account, messages your church sends are delivered by Meta under Meta's terms.",
            "Information is stored outside Nigeria, in the European Union, with providers that apply strong, audited security controls, as the Act permits for adequate protection.",
          ],
        },
        {
          title: "How we protect it",
          body: [
            <>
              Each church&apos;s information is separated at the database level. Access is limited by roles and permissions, private pastoral notes need a dedicated
              permission, and sensitive actions are recorded in an audit log. Integration credentials are encrypted. Read more on our{" "}
              <Link href="/security" className="text-emerald-700 hover:underline">Security page</Link>.
            </>,
          ],
        },
        {
          title: "How long we keep it",
          body: [
            "Your church's records are kept while the church uses KOIN. When an owner asks us to delete the workspace, we delete it within 30 days, and it leaves our backups within a further 30 days. Payment records are kept for as long as tax law requires.",
          ],
        },
        {
          title: "Your rights",
          body: [
            "You can ask to see, correct, export or delete personal information, object to its use, or withdraw consent. Church members should usually ask their church first, as it controls their records; we will help the church respond.",
            <>
              To make a request or complaint, <Link href="/contact" className="text-emerald-700 hover:underline">contact us</Link>. We reply within 30 days. You can also complain to the Nigeria Data Protection Commission.
            </>,
          ],
        },
        {
          title: "Cookies",
          body: ["KOIN uses only essential cookies: to keep you signed in, remember your light or dark appearance, and remember a pilot invitation while you sign up. There are no advertising or tracking cookies."],
        },
        {
          title: "Changes",
          body: ["If we change this policy in a way that matters, we will email church owners before the change applies."],
        },
      ]}
    />
    </>
  );
}
