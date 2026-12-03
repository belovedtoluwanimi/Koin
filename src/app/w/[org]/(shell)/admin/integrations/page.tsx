import type { Metadata } from "next";
import { Mail, MessageCircle, Smartphone } from "lucide-react";
import { AccessDenied } from "@/components/app/access-denied";
import { DisconnectWhatsApp, WhatsAppConnectForm } from "@/components/admin/integrations";
import { Badge, Card, PageHeader } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { emailConfigured } from "@/server/email";
import { listIntegrations } from "@/server/services/admin";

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
  const rows = await listIntegrations(ctx);
  const wa = rows.find((r) => r.provider === "whatsapp");
  const waOn = wa?.status === "connected";
  const emailOn = emailConfigured();

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Integrations"
        description="Connect the channels your church already uses. KOIN never pretends a message was delivered: until a channel is connected, messages are saved with the status “Not sent”."
      />
      <div className="flex flex-col gap-4">
        <Card className="p-5 sm:p-6">
          <Head
            icon={<MessageCircle />}
            title="WhatsApp Business"
            status={waOn ? <Badge tone="emerald" dot>Connected</Badge> : <Badge>Not connected</Badge>}
          >
            {waOn ? (
              <>
                Sending from <strong className="text-ink">{wa?.displayInfo.phone ?? "your WhatsApp number"}</strong>
                {wa?.updatedAt && <> · connected {formatDate(wa.updatedAt)}</>}. Welcome, follow-up and prayer messages are delivered through the WhatsApp Cloud API.
              </>
            ) : (
              <>
                Uses the official WhatsApp Cloud API from Meta. You&apos;ll need a WhatsApp Business account, a phone number ID and a permanent access token. Note: Meta only
                allows free-form messages within 24 hours of a person&apos;s last message; outside that window Meta may reject the send and KOIN will show it as failed.
              </>
            )}
          </Head>
          <div className="mt-5 border-t border-sand-100 pt-5">
            <WhatsAppConnectForm slug={org} connected={waOn} />
            {waOn && (
              <div className="mt-4">
                <DisconnectWhatsApp slug={org} />
              </div>
            )}
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <Head icon={<Mail />} title="Email" status={emailOn ? <Badge tone="emerald" dot>Active</Badge> : <Badge tone="warning">Not configured</Badge>}>
            {emailOn
              ? "Transactional email (invitations, password resets and notification emails) is delivered through KOIN's email provider."
              : "Email isn't set up on this server yet. Add GMAIL_USER and GMAIL_APP_PASSWORD (or SMTP_* or RESEND_API_KEY) in your hosting settings. Until then, invitations show a link you can share yourself and email notifications are not sent."}
          </Head>
        </Card>

        <Card className="p-5 sm:p-6">
          <Head icon={<Smartphone />} title="SMS" status={<Badge>Not available yet</Badge>}>
            SMS delivery isn&apos;t available in KOIN yet. Messages sent to the SMS channel are recorded as “Not sent” so nothing is lost.
          </Head>
        </Card>
      </div>
    </>
  );
}
