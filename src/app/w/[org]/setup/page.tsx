import type { Metadata } from "next";
import { count, eq } from "drizzle-orm";
import { Check } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { KoinLogo } from "@/components/brand/logo";
import { FollowUpStep, InfoStep, InviteStep, LogoStep, MinistriesStep, PathwayStep, SizeStep } from "@/components/setup/steps";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { DEFAULT_MINISTRIES, DEFAULT_PATHWAY } from "@/lib/constants";
import { fileUrl } from "@/lib/files";
import { cn } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { discipleshipPathways } from "@/server/db/schema";
import { listRoles, listTeam } from "@/server/services/admin";
import { getVisitorAutomation } from "@/server/services/automations";
import { listStages } from "@/server/services/followup";
import { getOrganizationProfile } from "@/server/services/organizations";
import { setupFinishAction, setupSkipAction } from "./actions";

export const metadata: Metadata = { title: "Set up your church" };

const STEPS: Record<number, { title: string; description: string; optional?: boolean }> = {
  3: { title: "Tell us about your church", description: "Where you gather and how people can reach you." },
  4: { title: "Add your logo", description: "It appears in your workspace and on your public connect card.", optional: true },
  5: { title: "Your church at a glance", description: "This helps us tailor KOIN's defaults. You can change it anytime." },
  6: { title: "Invite your team", description: "Care is shared work. Invite the people who'll follow up, pray and lead.", optional: true },
  7: { title: "Choose your ministries", description: "Used to organise people and teams." },
  8: { title: "Shape your follow-up journey", description: "The path every visitor walks, from first visit to belonging." },
  9: { title: "Start a discipleship pathway", description: "A simple, structured path for new believers.", optional: true },
  10: { title: "Your workspace is ready", description: "Everything is in place. You can refine any of this in Church settings." },
};

function Skip({ slug, next }: { slug: string; next: number }) {
  return (
    <form action={setupSkipAction}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="next" value={next} />
      <Button type="submit" variant="ghost">
        Skip for now
      </Button>
    </form>
  );
}

export default async function SetupPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ step?: string }> }) {
  const { org: slug } = await params;
  const ctx = await requireOrgPage(slug);
  if (!ctx.can("organization.manage")) redirect(`/w/${slug}`);
  const { org, settings } = await getOrganizationProfile(ctx);
  const raw = Number((await searchParams).step);
  if (!Number.isInteger(raw) || raw < 3 || raw > 10) {
    if (org.onboardingCompletedAt) redirect(`/w/${slug}`);
    redirect(`/w/${slug}/setup?step=${Math.min(Math.max(org.onboardingStep, 3), 10)}`);
  }
  const step = raw;
  const meta = STEPS[step]!;

  let body: React.ReactNode = null;
  if (step === 3) {
    body = (
      <InfoStep
        slug={slug}
        org={{
          name: org.name,
          description: org.description,
          address: org.address,
          city: org.city,
          country: org.country,
          timezone: org.timezone,
          phone: org.phone,
          email: org.email,
          website: org.website,
          size: org.size,
          churchType: org.churchType,
          socialLinks: org.socialLinks ?? {},
        }}
      />
    );
  } else if (step === 4) {
    body = <LogoStep slug={slug} logoUrl={fileUrl(org.logoFileId)} />;
  } else if (step === 5) {
    body = <SizeStep slug={slug} org={{ size: org.size, churchType: org.churchType }} />;
  } else if (step === 6) {
    const [roles, team] = await Promise.all([listRoles(ctx), listTeam(ctx)]);
    body = (
      <div className="flex flex-col gap-6">
        <InviteStep slug={slug} roles={roles.filter((r) => !r.isOwner).map((r) => ({ id: r.id, name: r.name }))} />
        {team.pending.length > 0 && (
          <ul className="divide-y divide-sand-100 rounded-md border border-sand-200 bg-surface">
            {team.pending.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="truncate">{p.email}</span>
                <Badge>{p.roleName}</Badge>
              </li>
            ))}
          </ul>
        )}
        <form action={setupSkipAction}>
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="next" value={7} />
          <Button type="submit">{team.pending.length ? "Continue" : "Continue without inviting"}</Button>
        </form>
      </div>
    );
  } else if (step === 7) {
    body = <MinistriesStep slug={slug} selected={settings.ministries} options={DEFAULT_MINISTRIES} />;
  } else if (step === 8) {
    const [stages, automation] = await Promise.all([listStages(ctx), getVisitorAutomation(ctx)]);
    body = (
      <FollowUpStep
        slug={slug}
        stages={stages.map((s) => ({ id: s.id, name: s.name, milestone: s.milestone }))}
        dueHours={settings.followUpDueHours}
        automationOn={automation.config.isEnabled}
      />
    );
  } else if (step === 9) {
    const [existing] = await ctx.run((tx) => tx.select({ n: count() }).from(discipleshipPathways).where(eq(discipleshipPathways.organizationId, ctx.orgId)));
    const has = (existing?.n ?? 0) > 0;
    body = (
      <div className="flex flex-col gap-5">
        <div className="rounded-lg border border-sand-200 bg-surface p-5">
          <p className="font-semibold">{DEFAULT_PATHWAY.name}</p>
          <p className="mt-1 text-[13px] text-sand-600">{DEFAULT_PATHWAY.description}</p>
          <ol className="mt-4 grid gap-2 sm:grid-cols-2">
            {DEFAULT_PATHWAY.steps.map((s, i) => (
              <li key={s} className="flex items-center gap-2 text-sm text-sand-700">
                <span className="grid size-6 place-items-center rounded-full bg-emerald-50 text-[11px] font-semibold text-emerald-700">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          {has && <p className="mt-4 text-[13px] text-emerald-700">You already have a pathway — you can add more anytime in Discipleship.</p>}
        </div>
        <p className="text-[13px] text-sand-500">Progress is an organisational tool for walking alongside people — never a measure of anyone&apos;s faith.</p>
        <PathwayStep slug={slug} hasPathway={has} />
      </div>
    );
  } else if (step === 10) {
    const done = [
      "Church profile",
      org.logoFileId ? "Logo" : null,
      "Team invitations",
      "Ministries",
      "Follow-up journey & welcome automation",
      "Discipleship",
      "Public connect card & prayer form",
    ].filter(Boolean) as string[];
    body = (
      <div className="flex flex-col gap-6">
        <ul className="flex flex-col gap-2">
          {done.map((d) => (
            <li key={d} className="flex items-center gap-3 text-[15px]">
              <span className="grid size-6 place-items-center rounded-full bg-emerald-600 text-white">
                <Check className="size-3.5" />
              </span>
              {d}
            </li>
          ))}
        </ul>
        <form action={setupFinishAction}>
          <input type="hidden" name="slug" value={slug} />
          <Button type="submit" size="lg">
            Enter your dashboard
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <header className="flex items-center justify-between px-5 py-5 sm:px-10">
        <KoinLogo />
        {org.onboardingCompletedAt && (
          <Link href={`/w/${slug}`} className="text-sm text-sand-600 hover:text-ink">
            Back to workspace
          </Link>
        )}
      </header>
      <div className="mx-auto w-full max-w-[640px] flex-1 px-5 pt-4 pb-16 sm:pt-10">
        <div className="mb-8">
          <p className="mb-3 text-[13px] font-medium text-emerald-700">Step {step} of 10</p>
          <div className="flex gap-1.5" aria-hidden>
            {Array.from({ length: 10 }, (_, i) => (
              <span key={i} className={cn("h-1 flex-1 rounded-full", i < step ? "bg-emerald-600" : "bg-sand-200")} />
            ))}
          </div>
        </div>
        <h1 className="text-[28px] font-semibold tracking-tight">{meta.title}</h1>
        <p className="mt-1.5 mb-8 text-[15px] text-sand-600">{meta.description}</p>
        <div className="animate-rise">{body}</div>
        <div className="mt-8 flex items-center justify-between border-t border-sand-200 pt-5">
          {step > 3 ? (
            <Link href={`/w/${slug}/setup?step=${step - 1}`} className="text-sm text-sand-600 hover:text-ink">
              ← Back
            </Link>
          ) : (
            <span />
          )}
          {meta.optional && step !== 6 && <Skip slug={slug} next={step + 1} />}
        </div>
      </div>
    </div>
  );
}
