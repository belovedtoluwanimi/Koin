import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { LegalPage } from "@/components/marketing/legal";

export const metadata: Metadata = pageMetadata({
  path: "/refunds",
  title: "Refund policy",
  description:
    "Cancelling, renewals and refunds for KOIN plans.",
});

export default function RefundsPage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Refund policy", path: "/refunds" }])} />
      <LegalPage
      eyebrow="Refund policy"
      title={
        <>
          Fair to churches, <em className="text-emerald-700">always.</em>
        </>
      }
      lede="We want every church to be glad it chose KOIN. If something isn't right, here is exactly what happens."
      sections={[
        {
          title: "Try before you pay",
          body: ["The Free plan costs nothing and has no time limit, and pilot churches get their plan free for the stated period. You only ever pay when you choose a paid plan yourself."],
        },
        {
          title: "14-day refund on new plans",
          body: [
            "If you pay for a plan for the first time and decide within 14 days that KOIN isn't right for your church, we will refund that payment in full. Your church then moves to the Free plan; nothing is deleted.",
          ],
        },
        {
          title: "Renewals you didn't want",
          body: [
            "If a monthly or yearly plan renews automatically and you meant to cancel, tell us within 14 days of the renewal and haven't used the paid features since, and we will refund it in full.",
          ],
        },
        {
          title: "Cancelling",
          body: [
            "You can turn off automatic renewal at any time in Administration → Billing. Your plan keeps running until the end of the period you've paid for, then moves to the Free plan. Outside the cases above, we don't refund part-used periods.",
          ],
        },
        {
          title: "Changing plan",
          body: ["When you change plan, the new plan starts that day and the value of any unused days on your old plan is added as extra days on the new one, so you never pay twice for the same time."],
        },
        {
          title: "Mistakes and double charges",
          body: ["If you were charged twice, charged the wrong amount, or charged after cancelling, we refund the mistaken amount in full, whenever you notice it."],
        },
        {
          title: "How to ask, and how long it takes",
          body: [
            <>
              <Link href="/contact" className="text-emerald-700 hover:underline">Contact us</Link> with your church&apos;s name and the payment reference shown in Billing. We
              confirm within 2 working days. Refunds go back to the card or account you paid with through Paystack, and usually arrive within 5 to 10 working days,
              depending on your bank.
            </>,
          ],
        },
      ]}
    />
    </>
  );
}
