import { CalendarClock, ChevronLeft, HeartHandshake, Mail, MessageCircle, Phone, Plus } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { StatusBadge } from "@/components/app/status";
import { Timeline } from "@/components/app/timeline";
import { AddTaskButton } from "@/components/followup/add-task";
import { AssigneeSelect, StageStepper } from "@/components/followup/journey-controls";
import { TaskActions } from "@/components/followup/task-actions";
import { MessageComposer } from "@/components/messages/composer";
import { toWhatsAppNumber } from "@/lib/phone";
import { HouseholdCard } from "@/components/people/household-card";
import { PersonPhoto } from "@/components/people/person-photo";
import { fileUrl } from "@/lib/files";
import { formatCustomValue, listCustomFields } from "@/server/services/custom-fields";
import { AttendanceButton, EditPersonButton, PersonMenu } from "@/components/people/profile-actions";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Card, CardHeader, Progress } from "@/components/ui/primitives";
import { label } from "@/lib/constants";
import { formatDayMonth, hasRealYear } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn, formatDate, relative } from "@/lib/utils";
import { todayIn } from "@/lib/dates";
import { requireOrgPage } from "@/server/authz/context";
import { NotFoundError } from "@/server/errors";
import { listActivities } from "@/server/services/activity";
import { personServiceAttendance } from "@/server/services/attendance";
import { listCases } from "@/server/services/care";
import { personGiving } from "@/server/services/giving";
import { personServing } from "@/server/services/serving";
import { BlockoutForm, RemoveBlockout } from "@/components/serving/serving";
import { getHouseholdForPerson } from "@/server/services/households";
import { getFollowUpForPerson } from "@/server/services/followup";
import { consentProblem } from "@/server/services/consent";
import { listMessages, listTemplates } from "@/server/services/messaging";
import { getOrganizationProfile } from "@/server/services/organizations";
import { displayName, getPersonProfile, listAssignableTeam } from "@/server/services/people";
import { mergedTarget, possibleDuplicatesOf } from "@/server/services/people-tools";
import { listPrayer } from "@/server/services/prayer";
import { placementOptions, suggestFellowship } from "@/server/services/groups";
import { PlaceSelect } from "@/components/groups/placement";
import { runInTenant } from "@/server/db";
import { integrations } from "@/server/db/schema";
import { and, eq } from "drizzle-orm";

export default async function PersonPage({ params, searchParams }: { params: Promise<{ org: string; id: string }>; searchParams: Promise<{ merged?: string }> }) {
  const { org, id } = await params;
  const { merged } = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("people.view")) return <AccessDenied what="people profiles" />;
  const base = `/w/${org}`;

  let profile;
  try {
    profile = await getPersonProfile(ctx, id);
  } catch (e) {
    if (e instanceof NotFoundError) {
      // A record merged into another opens the one it was merged into.
      const to = await mergedTarget(ctx, id);
      if (to) redirect(`/w/${org}/people/${to}`);
      notFound();
    }
    throw e;
  }
  const { person, leader, groups, pathways, lastSeen } = profile;
  const name = displayName(person);
  const canCare = ctx.can("care.view") || ctx.can("care.view_all");

  const canMerge = ctx.can("people.edit") && ctx.can("people.delete");
  const [household, giving, sundays, duplicates, serve] = await Promise.all([
    getHouseholdForPerson(ctx, id),
    ctx.can("giving.view") ? personGiving(ctx, id) : null,
    ctx.canAny("attendance.view", "attendance.record") ? personServiceAttendance(ctx, id) : null,
    canMerge ? possibleDuplicatesOf(ctx, id) : [],
    ctx.canAny("serving.view", "serving.manage") ? personServing(ctx, id) : null,
  ]);
  const [followUp, team, timeline, cases, prayers, messages, templates, settings, connectedChannels] = await Promise.all([
    ctx.can("followup.view") ? getFollowUpForPerson(ctx, id) : null,
    listAssignableTeam(ctx),
    listActivities(ctx, { personId: id, permissions: ctx.permissions, limit: 25 }),
    canCare ? listCases(ctx, { personId: id, status: "all" }) : [],
    listPrayer(ctx, "all", 10, id),
    ctx.can("messages.view") ? listMessages(ctx, { personId: id, limit: 5 }) : [],
    ctx.can("messages.send") ? listTemplates(ctx) : [],
    ctx.can("people.edit") ? getOrganizationProfile(ctx) : null,
    runInTenant(ctx.orgId, ctx.userId, async (tx) => {
      const rows = await tx
        .select({ provider: integrations.provider })
        .from(integrations)
        .where(and(eq(integrations.organizationId, ctx.orgId), eq(integrations.status, "connected")));
      return new Set(rows.map((r) => r.provider));
    }),
  ]);
  const waConnected = connectedChannels.has("whatsapp");
  const fields = await listCustomFields(ctx);
  const fu = followUp?.followUp;
  const placeOptions = await placementOptions(ctx);
  const pendingTasks = followUp?.tasks.filter((t) => t.status === "pending") ?? [];
  const doneTasks = followUp?.tasks.filter((t) => t.status === "completed").slice(0, 3) ?? [];
  const waNumber = toWhatsAppNumber(person.phone, ctx.org.country, ctx.org.timezone);

  const overview: [string, React.ReactNode][] = [
    ["First visited", formatDate(person.firstVisitAt)],
    ["Joined", person.joinedAt ? formatDate(person.joinedAt) : <span className="text-sand-400">Not yet</span>],
    ...(["sunday_school", "house_fellowship"] as const).map((kind): [string, React.ReactNode] => {
      const current = groups.find((g) => g.kind === kind);
      const opts = placeOptions[kind];
      if (opts) {
        return [
          kind === "sunday_school" ? "Sunday school" : "House fellowship",
          <PlaceSelect
            key={kind}
            slug={org}
            personId={id}
            kind={kind}
            value={current?.id ?? null}
            options={opts}
            suggestion={kind === "house_fellowship" ? suggestFellowship(person.city, opts)?.name : null}
          />,
        ];
      }
      return [
        kind === "sunday_school" ? "Sunday school" : "House fellowship",
        current ? (
          ctx.canAny("groups.view", "groups.manage") ? (
            <Link className="hover:underline" href={`${base}/groups/${current.id}`}>
              {current.name}
            </Link>
          ) : (
            current.name
          )
        ) : (
          <span className="text-amber-700">Not placed yet</span>
        ),
      ];
    }),
    [
      "Other groups",
      groups.filter((g) => g.kind === "small_group").length ? (
        groups
          .filter((g) => g.kind === "small_group")
          .map((g, i) => (
            <span key={g.id}>
              {i > 0 && ", "}
              {ctx.canAny("groups.view", "groups.manage") ? (
                <Link className="hover:underline" href={`${base}/groups/${g.id}`}>
                  {g.name}
                </Link>
              ) : (
                g.name
              )}
            </span>
          ))
      ) : (
        <span className="text-sand-400">None</span>
      ),
    ],
    ["Follow-up person", leader?.name ?? <span className="text-sand-400">No one yet</span>],
    ["Last seen", lastSeen ? `${formatDate(lastSeen)}` : <span className="text-sand-400">No attendance recorded</span>],
  ];
  if (sundays) overview.push(["Sundays (last 13 weeks)", sundays.length ? `${sundays.length} · last ${formatDate(sundays[0]!.date, { short: true })}` : <span className="text-sand-400">None recorded</span>]);
  if (person.dateOfBirth) overview.push(["Birthday", formatDayMonth(person.dateOfBirth, false)]);
  if (person.maritalStatus) overview.push(["Marital status", label(person.maritalStatus)]);
  if (person.weddingAnniversary) overview.push(["Wedding anniversary", formatDayMonth(person.weddingAnniversary)]);
  if (person.gender) overview.push(["Gender", label(person.gender)]);
  if (person.city) overview.push(["Area", person.city]);
  if (person.address) overview.push(["Address", person.address]);
  if (person.membershipNumber) overview.unshift(["Membership number", <span key="no" className="font-mono tabular">{person.membershipNumber}</span>]);
  for (const f of fields) {
    const v = formatCustomValue(f, person.custom[f.id]);
    if (v) overview.push([f.label, v]);
  }

  return (
    <div className="animate-rise">
      <Link href={`${base}/people`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> People
      </Link>

      <header className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {ctx.can("people.edit") ? (
            <PersonPhoto slug={org} personId={id} name={name} src={fileUrl(person.photoFileId)} />
          ) : (
            <Avatar name={name} src={fileUrl(person.photoFileId)} size="xl" className="max-sm:size-16 max-sm:text-xl" />
          )}
          <div className="min-w-0">
            <h1 className="text-[26px] font-semibold tracking-tight sm:text-[30px]">{name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <StatusBadge value={person.status} />
              {person.tags.map((t) => (
                <Link key={t} href={`${base}/people?tag=${encodeURIComponent(t)}`}>
                  <Badge>{t}</Badge>
                </Link>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {waNumber && (
            <Button variant="secondary" asChild>
              <a href={`https://wa.me/${waNumber}`} target="_blank" rel="noopener noreferrer">
                <MessageCircle /> WhatsApp
              </a>
            </Button>
          )}
          {person.phone && (
            <Button variant="secondary" size="icon" asChild>
              <a href={`tel:${person.phone}`} aria-label={`Call ${name}`}>
                <Phone />
              </a>
            </Button>
          )}
          {person.email && (
            <Button variant="secondary" size="icon" asChild>
              <a href={`mailto:${person.email}`} aria-label={`Email ${name}`}>
                <Mail />
              </a>
            </Button>
          )}
          {ctx.can("people.edit") && (
            <>
              <AttendanceButton slug={org} personId={id} />
              <EditPersonButton
                slug={org}
                personId={id}
                team={team}
                ministries={settings?.settings.ministries ?? []}
                defaults={{ ...person, tags: person.tags, ministries: person.ministries }}
                customFields={fields}
                autoNumber={settings?.settings.membershipAuto}
              />
            </>
          )}
          {ctx.can("people.delete") && <PersonMenu slug={org} personId={id} name={name} />}
        </div>
      </header>

      {merged && (
        <p role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          Merged. Everything from the duplicate record is now here.
        </p>
      )}
      {duplicates.length > 0 && (
        <Card className="mb-6 border-warning/30 p-4" data-testid="possible-duplicates">
          <p className="mb-2 text-sm font-medium">This might be the same person as:</p>
          <ul className="flex flex-col gap-2">
            {duplicates.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  <Link href={`${base}/people/${d.id}`} className="font-medium hover:underline">
                    {d.name}
                  </Link>{" "}
                  <span className="text-sand-500">
                    · {d.reason}
                    {d.phone && ` · ${d.phone}`}
                  </span>
                </span>
                <Button size="sm" variant="secondary" asChild>
                  <Link href={`${base}/people/${id}/merge?with=${d.id}`}>Compare and merge</Link>
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader title="Overview" />
            <dl className="grid gap-x-6 gap-y-4 px-5 pb-5 sm:grid-cols-2">
              {overview.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-sand-500">{k}</dt>
                  <dd className="mt-0.5 text-sm text-ink">{v}</dd>
                </div>
              ))}
              {pathways.map((p) => {
                const pct = p.total ? (p.completed / p.total) * 100 : 0;
                return (
                  <div key={p.participantId} className="sm:col-span-2">
                    <dt className="text-xs text-sand-500">Discipleship</dt>
                    <dd className="mt-1 text-sm">
                      <div className="flex items-center justify-between gap-3">
                        <Link href={`${base}/discipleship/${p.pathwayId}`} className="font-medium hover:underline">
                          {p.name}
                        </Link>
                        <span className="text-[13px] text-sand-500 tabular">
                          {p.status === "completed" ? "Completed" : `${p.completed} of ${p.total} steps`}
                        </span>
                      </div>
                      <Progress value={pct} className="mt-2" label={`${p.name} progress`} />
                    </dd>
                  </div>
                );
              })}
            </dl>
            {(person.phone || person.email || person.ministries.length > 0) && (
              <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-sand-100 px-5 py-4 text-[13px] text-sand-600">
                {person.phone && (
                  <span>
                    {person.phone}
                    {person.phoneFlaggedAt && (
                      <span className="ml-2 text-amber-800" data-testid="phone-flag">
                        Reported as a wrong number ({formatDate(person.phoneFlaggedAt)})
                      </span>
                    )}
                  </span>
                )}
                {person.email && <span>{person.email}</span>}
                {person.ministries.length > 0 && <span>Serves in {person.ministries.join(", ")}</span>}
                {person.whatsappOptOutAt ? (
                  <span className="text-amber-800">Replied STOP on WhatsApp ({formatDate(person.whatsappOptOutAt)})</span>
                ) : (
                  person.whatsappOptIn && <span className="text-emerald-700">WhatsApp opted in</span>
                )}
                {person.emailOptOutAt && <span className="text-amber-800">Unsubscribed from emails</span>}
              </div>
            )}
          </Card>

          {fu && followUp && (
            <Card>
              <CardHeader
                title="Follow-up journey"
                description={`Visited ${formatDate(fu.visitDate)} · ${label(fu.source)}${fu.howHeard ? ` · ${fu.howHeard}` : ""}`}
                action={ctx.can("followup.create") ? <AddTaskButton slug={org} personId={id} team={team} canAssign={ctx.can("followup.assign")} me={ctx.userId} /> : null}
              />
              <div className="flex flex-col gap-5 px-5 pb-5">
                <StageStepper slug={org} followUpId={fu.id} personId={id} stages={followUp.stages} currentId={fu.stageId} canEdit={ctx.can("followup.edit")} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="mb-1.5 text-xs text-sand-500">Follow-up owner</p>
                    {ctx.can("followup.assign") ? (
                      <AssigneeSelect slug={org} followUpId={fu.id} personId={id} team={team} current={fu.assignedToId} />
                    ) : (
                      <p className="text-sm">{fu.assigneeName ?? "Unassigned"}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 sm:items-end">
                    {fu.wantsContact ? <Badge tone="emerald">Happy to be contacted</Badge> : <Badge tone="warning">Prefers no contact</Badge>}
                    {fu.wantsGroup && <Badge tone="info">Interested in a group</Badge>}
                  </div>
                </div>
                {pendingTasks.length > 0 && (
                  <ul className="flex flex-col gap-2">
                    {pendingTasks.map((t) => {
                      const overdue = new Date(t.dueAt) < new Date();
                      return (
                        <li key={t.id} className={cn("rounded-lg border p-3.5", overdue ? "border-danger/25 bg-danger-soft/40" : "border-sand-200")}>
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-medium">{t.title}</p>
                              <p className="text-xs text-sand-500">
                                {label(t.method)} · {t.assigneeName ?? "Unassigned"}
                              </p>
                            </div>
                            <span className={cn("flex items-center gap-1 text-xs", overdue ? "font-semibold text-danger" : "text-sand-500")}>
                              <CalendarClock className="size-3.5" />
                              {overdue ? `Follow-up overdue · due ${relative(t.dueAt)}` : `Due ${relative(t.dueAt)}`}
                            </span>
                          </div>
                          <TaskActions
                            slug={org}
                            task={t}
                            personName={person.preferredName || person.firstName}
                            team={team}
                            canComplete={ctx.can("followup.complete") && (t.assignedToId === ctx.userId || ctx.can("followup.assign"))}
                            canEdit={ctx.can("followup.edit")}
                            canAssign={ctx.can("followup.assign")}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
                {doneTasks.length > 0 && (
                  <div>
                    <p className="mb-2 text-xs font-medium text-sand-500">Recent contact</p>
                    <ul className="flex flex-col gap-2">
                      {doneTasks.map((t) => (
                        <li key={t.id} className="text-sm">
                          <span className="text-ink">{t.title}</span>
                          <span className="text-sand-500"> · {formatDate(t.completedAt, { short: true })}</span>
                          {t.outcome && <p className="mt-0.5 text-[13px] text-sand-600">&ldquo;{t.outcome}&rdquo;</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </Card>
          )}

          {ctx.can("messages.send") && (
            <Card>
              <CardHeader
                title="Send a message"
                action={
                  ctx.can("messages.view") && messages.length > 0 ? (
                    <Link href={`${base}/messages?person=${id}`} className="text-[13px] font-medium text-emerald-700 hover:underline">
                      History
                    </Link>
                  ) : null
                }
              />
              <div className="px-5 pb-5">
                <MessageComposer
                  slug={org}
                  personId={id}
                  firstName={person.preferredName || person.firstName}
                  hasPhone={!!person.phone}
                  hasEmail={!!person.email}
                  templates={templates}
                  whatsappConnected={waConnected}
                  smsConnected={connectedChannels.has("sms")}
                  waNumber={waNumber}
                  vars={{ first_name: person.preferredName || person.firstName, last_name: person.lastName, church_name: ctx.org.name }}
                  consent={{ whatsapp: consentProblem(person, "whatsapp"), email: consentProblem(person, "email"), sms: consentProblem(person, "sms") }}
                />
                {messages.length > 0 && (
                  <ul className="mt-5 flex flex-col gap-2 border-t border-sand-100 pt-4">
                    {messages.map((m) => (
                      <li key={m.id} className="rounded-lg bg-sand-50 px-3.5 py-2.5">
                        <div className="mb-1 flex items-center justify-between gap-2 text-xs text-sand-500">
                          <span>
                            {label(m.channel)} · {m.senderName ?? "KOIN"} · {relative(m.createdAt)}
                          </span>
                          <StatusBadge value={m.status} />
                        </div>
                        <p className="line-clamp-2 text-[13px] text-sand-700">{m.body}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <HouseholdCard
            slug={org}
            personId={id}
            canEdit={ctx.can("people.edit")}
            suggestedName={`The ${person.lastName || person.firstName} Family`}
            household={
              household && {
                id: household.id,
                name: household.name,
                address: household.address,
                primaryContactId: household.primaryContactId,
                members: household.members.map((m) => ({
                  personId: m.personId,
                  name: `${m.preferredName || m.firstName} ${m.lastName}`.trim(),
                  role: m.role,
                  age: ageOf(m.dateOfBirth),
                })),
              }
            }
          />

          {serve && (serve.teams.length > 0 || serve.upcoming.length > 0 || serve.away.length > 0 || serve.canManage) && (
            <Card aria-label="Serving">
              <CardHeader
                title="Serving"
                description={serve.teams.length ? serve.teams.map((t) => t.name).join(", ") : "Not on a serving team"}
                action={
                  <Link href={`${base}/serving/teams`} className="text-[13px] font-medium text-emerald-700 hover:underline">
                    Teams
                  </Link>
                }
              />
              <div className="flex flex-col gap-4 px-5 pb-5">
                {serve.upcoming.length > 0 && (
                  <ul className="flex flex-col gap-1.5 text-sm">
                    {serve.upcoming.map((u) => (
                      <li key={u.id} className="flex flex-wrap items-center gap-x-2">
                        <Link href={`${base}/serving/${u.serviceId}/${u.date}`} className="hover:underline">
                          {formatDate(u.date, { short: true })} · {u.positionName}
                        </Link>
                        <span className="text-[13px] text-sand-500">{u.serviceName}</span>
                        <Badge tone={u.status === "accepted" ? "emerald" : u.status === "declined" ? "warning" : "info"}>
                          {u.status === "accepted" ? "Confirmed" : u.status === "declined" ? "Can't make it" : "Waiting"}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
                {(serve.away.length > 0 || serve.canManage) && (
                  <div>
                    <p className="mb-1.5 text-[13px] font-medium text-sand-700">Dates away</p>
                    {serve.away.length > 0 && (
                      <ul className="mb-2 flex flex-col gap-1 text-sm">
                        {serve.away.map((b) => (
                          <li key={b.id} className="flex items-center gap-2">
                            <span>
                              {formatDate(b.startsOn, { short: true })}
                              {b.endsOn !== b.startsOn && ` to ${formatDate(b.endsOn, { short: true })}`}
                              {b.reason && <span className="text-sand-500"> · {b.reason}</span>}
                            </span>
                            {serve.canManage && <RemoveBlockout slug={org} id={b.id} personId={id} />}
                          </li>
                        ))}
                      </ul>
                    )}
                    {serve.canManage && <BlockoutForm slug={org} personId={id} today={todayIn(ctx.org.timezone)} />}
                  </div>
                )}
              </div>
            </Card>
          )}
          {giving && (
            <Card>
              <CardHeader
                title="Giving"
                description={
                  giving.yearToDate.length
                    ? `${giving.year} so far: ${giving.yearToDate.map((t) => formatMoney(t.total, t.currency)).join(" + ")}`
                    : `No gifts recorded in ${giving.year}`
                }
                action={
                  <span className="flex gap-3">
                    <Link href={`${base}/giving/statement?person=${id}&year=${giving.year}`} className="text-[13px] font-medium text-emerald-700 hover:underline">
                      Statement
                    </Link>
                    <Link href={`${base}/giving?person=${id}`} className="text-[13px] font-medium text-emerald-700 hover:underline">
                      All giving
                    </Link>
                  </span>
                }
              />
              {giving.recent.length > 0 && (
                <ul className="divide-y divide-sand-100 px-5 pb-3">
                  {giving.recent.slice(0, 5).map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate">{d.fundName}</span>
                        <span className="block text-xs text-sand-500">
                          {formatDate(d.receivedAt)} · {label(d.method)}
                        </span>
                      </span>
                      <span className="font-medium tabular">{formatMoney(d.amountMinor, d.currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {canCare && (
            <Card>
              <CardHeader
                title="Care"
                action={
                  ctx.can("care.create") ? (
                    <Button size="sm" variant="secondary" asChild>
                      <Link href={`${base}/care/new?person=${id}`}>
                        <Plus /> Open case
                      </Link>
                    </Button>
                  ) : null
                }
              />
              <div className="px-5 pb-5">
                {cases.length === 0 ? (
                  <p className="text-sm text-sand-500">No care cases you can see.</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {cases.map((c) => (
                      <li key={c.id}>
                        <Link href={`${base}/care/${c.id}`} className="flex items-center gap-3 rounded-md border border-sand-200 p-3 hover:bg-sand-50">
                          <HeartHandshake className="size-4 text-sand-400" />
                          <span className="min-w-0 flex-1 truncate text-sm">{c.title}</span>
                          <StatusBadge value={c.status} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          )}

          {prayers.length > 0 && (
            <Card>
              <CardHeader title="Prayer" />
              <ul className="flex flex-col gap-3 px-5 pb-5">
                {prayers.map((p) => (
                  <li key={p.id}>
                    <Link href={`${base}/prayer?focus=${p.id}`} className="block rounded-md border border-sand-200 p-3 hover:bg-sand-50">
                      <p className="line-clamp-2 text-[13px] text-sand-700">{p.body}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <StatusBadge value={p.status} />
                        <span className="text-xs text-sand-500">{relative(p.createdAt)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="Activity" />
            <div className="px-5 pb-5">
              {timeline.length === 0 ? <p className="text-sm text-sand-500">Nothing yet.</p> : <Timeline items={timeline} />}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/** Whole years since a YYYY-MM-DD date of birth. */
function ageOf(dob: string | null): number | null {
  return dob && hasRealYear(dob) ? Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 86400_000)) : null;
}
