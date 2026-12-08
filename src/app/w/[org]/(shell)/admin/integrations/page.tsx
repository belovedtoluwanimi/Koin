import type { Metadata } from "next";
import { HandCoins, Mail, MessageCircle, Smartphone } from "lucide-react";
import { AccessDenied } from "@/components/app/access-denied";
import {
  CopyValue,
  DisconnectGiving,
  DisconnectSms,
  GivingConnectForm,
  DisconnectWhatsApp,
  SmsConnectForm,
  SmsSettingsForm,
  SmsTestForm,
  WhatsAppConnectForm,
  WhatsAppTemplateForm,
  WhatsAppTestForm,
} from "@/components/admin/integrations";
import { Badge, Card, PageHeader } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { appUrl, emailConfigured } from "@/server/email";
import { env } from "@/server/env";
import { listIntegrations } from "@/server/services/admin";
import { givingIntegrationStatus } from "@/server/services/online-giving";
import { smsPlanStatus } from "@/server/services/sms";

export const metadata: Metadata = { title: "Integrations" };

function Head({ icon, title, status, children }: { icon: React.ReactNode; title: string; status: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-4">
      <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-sand-100 text-sand-700 [&_svg]:size-5">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {status}
        </div>
        <div className="mt-1 text-[13px] leading-relaxed text-sand-600">{children}</div>
      </div>
    </div>
  );
}

export default async function IntegrationsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("integrations.manage")) return <AccessDenied what="integrations" />;
  const [rows, smsPlan, giving] = await Promise.all([listIntegrations(ctx), smsPlanStatus(ctx), givingIntegrationStatus(ctx)]);
  const giveUrl = appUrl(`/c/${org}/give`);
  const sms = rows.find((r) => r.provider === "sms");
  const smsOn = sms?.status === "connected";
  const wa = rows.find((r) => r.provider === "whatsapp");
  const waOn = wa?.status === "connected";
  const emailOn = emailConfigured();
  const webhookUrl = appUrl("/api/webhooks/whatsapp");
  const webhookReady = !!env().WHATSAPP_WEBHOOK_VERIFY_TOKEN;

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Integrations"
        description="Connect the channels your church already uses. KOIN never pretends a message was delivered."
      />
      <div className="flex flex-col gap-4">
        <Card className="p-5 sm:p-6">
          <Head
            icon={<MessageCircle />}
            title="WhatsApp"
            status={waOn ? <Badge tone="emerald" dot>Automatic sending on</Badge> : <Badge tone="emerald">Works from your phone</Badge>}
          >
            {waOn ? (
              <>
                KOIN sends from <strong className="text-ink">{wa?.displayInfo.phone ?? "your WhatsApp number"}</strong>
                {wa?.displayInfo.name && <> ({wa.displayInfo.name})</>}
                {wa?.updatedAt && <> · connected {formatDate(wa.updatedAt)}</>}. Welcome, follow-up and broadcast messages go out automatically, and replies show up on
                each person&apos;s profile.
              </>
            ) : (
              <>
                Your team can already message anyone with <strong className="text-ink">Open in WhatsApp</strong> on their profile: it opens WhatsApp on your phone or computer
                with the message typed in, and KOIN keeps a record. Connect the WhatsApp Business Platform below to send automatically (welcome messages, broadcasts) and
                receive replies inside KOIN.
              </>
            )}
          </Head>

          {waOn ? (
            <div className="mt-5 grid gap-6 border-t border-sand-100 pt-5 lg:grid-cols-2">
              <section>
                <h3 className="mb-3 text-sm font-semibold">Test the connection</h3>
                <WhatsAppTestForm slug={org} />
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">Template for messages after 24 hours</h3>
                <p className="mb-3 text-[13px] text-sand-600">
                  WhatsApp only allows free-form messages within 24 hours of a person&apos;s last message. After that, KOIN re-sends your message inside this approved
                  template{wa?.displayInfo.template ? <> (now: <strong className="text-ink">{wa.displayInfo.template}</strong>)</> : null}.
                </p>
                <WhatsAppTemplateForm slug={org} current={wa?.displayInfo.template} />
              </section>
              <section className="lg:col-span-2">
                <h3 className="mb-1 text-sm font-semibold">Receive replies and delivery ticks</h3>
                {webhookReady ? (
                  <>
                    <p className="mb-3 text-[13px] text-sand-600">
                      In your Meta app → WhatsApp → Configuration, set this callback URL with your verify token, then subscribe to the <code>messages</code> field.
                    </p>
                    <CopyValue label="Callback URL" value={webhookUrl} />
                  </>
                ) : (
                  <p className="text-[13px] text-sand-600">
                    Your KOIN host needs a <code>WHATSAPP_WEBHOOK_VERIFY_TOKEN</code> (any long random text) and, recommended, <code>WHATSAPP_APP_SECRET</code> from your Meta app.
                    Then point the Meta webhook at <code>{webhookUrl}</code>.
                  </p>
                )}
              </section>
              <div className="flex flex-wrap items-center gap-3 border-t border-sand-100 pt-5 lg:col-span-2">
                <details className="flex-1">
                  <summary className="cursor-pointer text-[13px] font-medium text-emerald-700">Replace credentials</summary>
                  <div className="mt-4">
                    <WhatsAppConnectForm slug={org} connected />
                  </div>
                </details>
                <DisconnectWhatsApp slug={org} />
              </div>
            </div>
          ) : (
            <div className="mt-5 grid gap-6 border-t border-sand-100 pt-5 lg:grid-cols-[1fr_1.2fr]">
              <ol className="flex list-decimal flex-col gap-2 pl-5 text-[13px] leading-relaxed text-sand-700 marker:text-sand-400">
                <li>
                  Go to{" "}
                  <a className="font-medium text-emerald-700 underline" href="https://developers.facebook.com/apps" target="_blank" rel="noopener noreferrer">
                    developers.facebook.com/apps
                  </a>
                  , create a <strong>Business</strong> app and add the <strong>WhatsApp</strong> product.
                </li>
                <li>In WhatsApp → API setup, add your church&apos;s phone number (one not already used on the WhatsApp app) and copy its <strong>Phone number ID</strong>.</li>
                <li>
                  In Meta Business settings → System users, create a system user, give it your app and WhatsApp account, and generate a token with{" "}
                  <code>whatsapp_business_messaging</code> and <code>whatsapp_business_management</code>, set to <strong>never expire</strong>.
                </li>
                <li>
                  Optional: in WhatsApp Manager → Message templates, create a <strong>Utility</strong> template whose body is just <code>{"{{1}}"}</code> so KOIN can reach
                  people after 24 hours.
                </li>
                <li>Paste the details here, then send yourself a test message.</li>
              </ol>
              <WhatsAppConnectForm slug={org} connected={false} />
            </div>
          )}
        </Card>

        <Card className="p-5 sm:p-6">
          <Head icon={<Mail />} title="Email" status={emailOn ? <Badge tone="emerald" dot>Active</Badge> : <Badge tone="warning">Not configured</Badge>}>
            {emailOn
              ? "Transactional email (invitations, password resets and notification emails) is delivered through KOIN's email provider."
              : "Email isn't set up on this server yet. Add GMAIL_USER and GMAIL_APP_PASSWORD (or SMTP_* or RESEND_API_KEY) in your hosting settings. Until then, invitations show a link you can share yourself and email notifications are not sent."}
          </Head>
        </Card>

        <Card className="p-5 sm:p-6" id="sms">
          <Head
            icon={<Smartphone />}
            title="SMS"
            status={
              smsOn ? (
                <Badge tone="emerald" dot>
                  Connected
                </Badge>
              ) : smsPlan.included ? (
                <Badge>Not connected</Badge>
              ) : (
                <Badge tone="warning">Growth plan and above</Badge>
              )
            }
          >
            {smsOn ? (
              <>
                KOIN sends SMS through your church&apos;s own Termii account as <strong className="text-ink">{sms?.displayInfo.senderId}</strong>
                {sms?.displayInfo.balance && <> · balance when connected: {sms.displayInfo.balance}</>}.{" "}
                {sms?.displayInfo.fallback === "on"
                  ? "When WhatsApp can't reach someone who agreed to SMS, the message goes by SMS instead."
                  : "SMS is only sent when you choose it."}{" "}
                <span className="tabular">
                  {smsPlan.used.toLocaleString()}
                  {smsPlan.limit !== null && ` of ${smsPlan.limit.toLocaleString()}`} SMS this month.
                </span>
              </>
            ) : smsPlan.included ? (
              <>
                Connect your church&apos;s own{" "}
                <a className="font-medium text-emerald-700 underline" href="https://termii.com" target="_blank" rel="noopener noreferrer">
                  Termii
                </a>{" "}
                account to reach people by SMS, including when WhatsApp can&apos;t. Termii bills you directly for each SMS; KOIN never holds your credit. Only people who
                agreed to SMS (“Happy to receive SMS” on their profile) get them.
              </>
            ) : (
              <>SMS isn&apos;t part of the {smsPlan.planName} plan. It comes with Growth and above: see Billing. Messages sent to the SMS channel are kept as “Not sent” so nothing is lost.</>
            )}
          </Head>
          {smsOn ? (
            <div className="mt-5 grid gap-6 border-t border-sand-100 pt-5 lg:grid-cols-2">
              <section>
                <h3 className="mb-3 text-sm font-semibold">Test SMS</h3>
                <SmsTestForm slug={org} />
              </section>
              <section>
                <h3 className="mb-3 text-sm font-semibold">Settings</h3>
                <SmsSettingsForm slug={org} senderId={sms?.displayInfo.senderId} route={sms?.displayInfo.route} fallback={sms?.displayInfo.fallback === "on"} />
              </section>
              <div className="flex justify-end border-t border-sand-100 pt-5 lg:col-span-2">
                <DisconnectSms slug={org} />
              </div>
            </div>
          ) : (
            smsPlan.included && (
              <div className="mt-5 border-t border-sand-100 pt-5">
                <SmsConnectForm slug={org} />
              </div>
            )
          )}
        </Card>
        <Card className="p-5 sm:p-6" id="giving">
          <Head
            icon={<HandCoins />}
            title="Online giving"
            status={
              giving.connected ? (
                <Badge tone="emerald" dot>
                  {giving.info.mode === "test" ? "Connected (test mode)" : "Connected"}
                </Badge>
              ) : giving.included ? (
                <Badge>Not connected</Badge>
              ) : (
                <Badge tone="warning">Growth plan and above</Badge>
              )
            }
          >
            {giving.connected ? (
              <>
                People give on your church&apos;s give page and pay through your own Paystack account ({giving.info.key}
                {giving.info.balance && <>, balance when connected: {giving.info.balance}</>}). Paystack settles the money straight to your church&apos;s bank account; KOIN
                never holds it. Each gift is checked with Paystack, then recorded in Giving with a receipt emailed to the giver.
              </>
            ) : giving.included ? (
              <>
                Connect your church&apos;s own{" "}
                <a className="font-medium text-emerald-700 underline" href="https://paystack.com" target="_blank" rel="noopener noreferrer">
                  Paystack
                </a>{" "}
                account to take tithes and offerings online by card, bank transfer or USSD. The money goes straight to your church; Paystack charges its own fees, and KOIN
                takes nothing.
              </>
            ) : (
              <>Online giving isn&apos;t part of the {giving.planName} plan. It comes with Growth and above: see Billing.</>
            )}
          </Head>
          {giving.connected ? (
            <div className="mt-5 flex flex-col gap-4 border-t border-sand-100 pt-5">
              <CopyValue label="Give page" value={giveUrl} />
              <div>
                <CopyValue label="Webhook URL" value={giving.webhookUrl} />
                <p className="mt-1.5 text-xs text-sand-500">
                  Paste this into Paystack → Settings → API Keys &amp; Webhooks → Webhook URL ({giving.info.mode === "test" ? "Test" : "Live"}), so gifts are recorded even if
                  the giver closes the page before coming back. If your Paystack account already sends webhooks somewhere else, gifts are still recorded when the giver
                  returns to the thank-you page.
                </p>
              </div>
              <p className="text-xs text-sand-500">The give page link and its QR code are also under Organization → Public links. Only active funds are offered.</p>
              <GivingConnectForm slug={org} connected />
              <div className="flex justify-end border-t border-sand-100 pt-5">
                <DisconnectGiving slug={org} />
              </div>
            </div>
          ) : (
            giving.included && (
              <div className="mt-5 border-t border-sand-100 pt-5">
                <GivingConnectForm slug={org} connected={false} />
              </div>
            )
          )}
        </Card>
      </div>
    </>
  );
}
