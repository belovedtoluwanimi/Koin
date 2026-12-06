import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { LegalPage } from "@/components/marketing/legal";
import { COMPANY } from "@/lib/company";

export const metadata: Metadata = pageMetadata({
  path: "/terms",
  title: "Terms of service",
  description:
    "The agreement between your church and KOIN.",
});

export default function TermsPage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Terms of service", path: "/terms" }])} />
      <LegalPage
      eyebrow="Terms of service"
      title={
        <>
          Plain terms, <em className="text-emerald-700">kept simple.</em>
        </>
      }
      lede={`These terms are the agreement between your church and ${COMPANY.name} for using KOIN. By creating an account or paying for a plan, you agree to them.`}
      sections={[
        {
          title: "Who we are",
          body: [
            <>
              KOIN{COMPANY.name !== "KOIN" && ` (${COMPANY.name})`} is an independent company registered in Nigeria
              {COMPANY.registration && `, ${COMPANY.registration}`}
              {COMPANY.address && `, at ${COMPANY.address}`} (&ldquo;KOIN&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;).
              &ldquo;Your church&rdquo; means the church or ministry whose workspace you create or join, and &ldquo;you&rdquo; means the person using KOIN on its
              behalf.
            </>,
          ],
        },
        {
          title: "The service",
          body: [
            "KOIN is church connection software: a people directory, visitor follow-up, pastoral care, prayer, discipleship, groups, attendance, events, giving records and messaging by WhatsApp and email.",
            "We may improve, change or retire features. If we remove something your church relies on, we will tell you in advance where we reasonably can.",
          ],
        },
        {
          title: "Accounts",
          body: [
            "You must give accurate details, keep your password private and tell us straight away if you think someone else has used your account. The person who creates a church workspace is its first owner and decides who else can join and what they can see.",
            "You must be at least 18, and authorised by your church to agree to these terms on its behalf.",
          ],
        },
        {
          title: "Your church's information",
          body: [
            "Everything your church records in KOIN belongs to your church. We only use it to run KOIN for you, as our Privacy policy explains. You can export your people directory at any time.",
            "Your church is responsible for having a lawful reason to record the people it adds, including their consent to be contacted by WhatsApp, SMS or email, and for keeping pastoral and prayer information appropriately private using KOIN's permissions.",
          ],
        },
        {
          title: "Plans and payment",
          body: [
            <>
              Every church can use the Free plan. Paid plans are billed in Nigerian naira, in advance, monthly or yearly, at the prices on our{" "}
              <Link href="/pricing" className="text-emerald-700 hover:underline">pricing page</Link>; prices include VAT where it applies. Payments are processed by Paystack.
            </>,
            "If you pay by card, the card is saved securely by Paystack and your plan renews automatically at the end of each period until you turn renewal off in Billing. If you pay by transfer or USSD, we remind you before the period ends.",
            "If a plan isn't renewed, your church keeps it for 7 more days and then moves to the Free plan. Nothing is deleted, but you won't be able to add more than the Free plan allows until you upgrade.",
            "We may change prices. We will give at least 30 days' notice by email, and the new price applies from your next renewal.",
            <>
              Refunds are explained in our <Link href="/refunds" className="text-emerald-700 hover:underline">Refund policy</Link>.
            </>,
          ],
        },
        {
          title: "Pilot and promotional offers",
          body: [
            "A pilot or promotional link gives the stated plan free for the stated time, for one church. When it ends, the church moves to the Free plan unless it chooses a paid plan. We will remind you before it ends; you will never be charged without choosing a plan and paying.",
          ],
        },
        {
          title: "Acceptable use",
          body: [
            "Don't use KOIN to send spam or messages people haven't agreed to receive, to harass anyone, to break the law, or to try to access another church's information. Don't attempt to disrupt, overload or reverse-engineer the service.",
            "WhatsApp messages sent through your own WhatsApp Business account are also subject to Meta's policies, and Meta charges your church directly for them.",
            "We may suspend an account that breaks these rules or puts other churches at risk, and we will explain why.",
          ],
        },
        {
          title: "Availability and support",
          body: [
            "We work hard to keep KOIN available and your information safe, but we can't promise the service will never be interrupted. We give support by email and WhatsApp during Nigerian business hours.",
          ],
        },
        {
          title: "Ending the agreement",
          body: [
            "You can stop using KOIN at any time. An owner can ask us to delete the church workspace and everything in it; we will do so within 30 days, after giving you the chance to export your directory.",
            "We may end the service for a church with 30 days' notice, or straight away for a serious breach of these terms.",
          ],
        },
        {
          title: "Liability",
          body: [
            "KOIN is provided as is. To the extent the law allows, we are not liable for indirect losses, and our total liability to your church is limited to what it paid us in the 12 months before the claim. Nothing in these terms limits liability that cannot be limited by law.",
          ],
        },
        {
          title: "Changes and law",
          body: [
            "We may update these terms; we will email owners about significant changes at least 14 days before they apply. These terms are governed by the laws of the Federal Republic of Nigeria.",
          ],
        },
      ]}
    />
    </>
  );
}
