import { MessagesSquare } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs, SearchForm } from "@/components/app/filters";
import { StatusBadge } from "@/components/app/status";
import { DeleteTemplate, RetryButton, TemplateButton } from "@/components/messages/templates";
import { Avatar, Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { label } from "@/lib/constants";
import { formatDateTime } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { listMessages, listTemplates } from "@/server/services/messaging";
import { listIntegrationStatus } from "./status";

export const metadata = { title: "Messages" };

export default async function MessagesPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ tab?: string; q?: string; person?: string }> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("messages.view", "messages.send", "messages.manage")) return <AccessDenied what="messages" />;
  const tab = sp.tab === "templates" || !ctx.can("messages.view") ? "templates" : "history";
  const base = `/w/${org}/messages`;
  const [messages, templates, wa] = await Promise.all([
    tab === "history" ? listMessages(ctx, { q: sp.q, personId: sp.person, limit: 100 }) : [],
    tab === "templates" ? listTemplates(ctx) : [],
    listIntegrationStatus(ctx),
  ]);

  return (
    <div className="animate-rise">
      <PageHeader
        title="Messages"
        description="Bring your church communication closer to the people who need it."
        actions={tab === "templates" && ctx.can("messages.manage") ? <TemplateButton slug={org} /> : null}
      />
      {!wa && (
        <div className="mb-5 rounded-lg border border-sand-200 bg-sand-50 px-4 py-3 text-[13px] text-sand-700">
          Message anyone with <strong>Open in WhatsApp</strong> on their profile; it uses your own WhatsApp and KOIN keeps the record. For automatic welcome messages
          and replies inside KOIN,{" "}
          {ctx.can("integrations.manage") ? (
            <Link href={`/w/${org}/admin/integrations`} className="font-medium underline">
              connect WhatsApp Business
            </Link>
          ) : (
            "ask an administrator to connect WhatsApp Business."
          )}
        </div>
      )}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs
          label="Messages view"
          active={tab}
          items={[
            ...(ctx.can("messages.view") ? [{ key: "history", label: "History", href: base }] : []),
            { key: "templates", label: "Templates", href: `${base}?tab=templates` },
            ...(ctx.can("messages.manage") ? [{ key: "broadcasts", label: "Broadcasts", href: `${base}/broadcasts` }] : []),
          ]}
        />
        {tab === "history" && <SearchForm defaultValue={sp.q} placeholder="Search messages or names" />}
      </div>

      {tab === "history" &&
        (messages.length === 0 ? (
          <Card>
            <EmptyState icon={<MessagesSquare />} title="No messages yet" description="Messages you send from a person's profile will appear here." />
          </Card>
        ) : (
          <Card>
            <ul className="divide-y divide-sand-100">
              {messages.map((m) => {
                const inbound = m.direction === "inbound";
                const name = `${m.personFirst ?? ""} ${m.personLast ?? ""}`.trim() || (inbound ? (m.subject ?? `+${m.toAddress}`) : "Unknown");
                return (
                  <li key={m.id} className="flex gap-3 px-4 py-4 sm:px-5">
                    <Avatar name={name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {m.personId && ctx.can("people.view") ? (
                          <Link href={`/w/${org}/people/${m.personId}`} className="text-sm font-medium hover:underline">
                            {name}
                          </Link>
                        ) : (
                          <span className="text-sm font-medium">{name}</span>
                        )}
                        <Badge>{label(m.channel)}</Badge>
                        {inbound ? <Badge tone="emerald">Reply</Badge> : <StatusBadge value={m.status} />}
                        <span className="ml-auto text-xs text-sand-500">{formatDateTime(m.scheduledFor ?? m.createdAt, ctx.org.timezone)}</span>
                      </div>
                      <p className="mt-1.5 line-clamp-3 text-[13px] text-sand-700">{m.body}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-sand-500">
                        <span>
                          {inbound
                            ? `Replied to your church on WhatsApp${m.personId ? "" : " · not yet in your people list"}`
                            : m.providerMessageId === "manual:wa.me"
                              ? `Sent by ${m.senderName ?? "a team member"} from their own WhatsApp`
                              : `Sent by ${m.senderName ?? "KOIN automation"}`}
                        </span>
                        {m.statusReason && <span className="text-warning">· {m.statusReason}</span>}
                        {(m.status === "failed" || m.status === "not_sent") && ctx.can("messages.send") && <RetryButton slug={org} id={m.id} />}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}

      {tab === "templates" && (
        <div className="grid gap-3 md:grid-cols-2">
          {templates.map((t) => (
            <Card key={t.id} className="flex flex-col p-5">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold">{t.name}</h2>
                  <p className="text-xs text-sand-500">
                    {t.category} · {label(t.channel)}
                  </p>
                </div>
                {ctx.can("messages.manage") && (
                  <div className="flex">
                    <TemplateButton slug={org} t={t} />
                    <DeleteTemplate slug={org} id={t.id} name={t.name} />
                  </div>
                )}
              </div>
              <p className="whitespace-pre-wrap rounded-md bg-sand-50 p-3 text-[13px] leading-relaxed text-sand-700">{t.body}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
