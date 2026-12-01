/**
 * Small, faithful recreations of real KOIN interface pieces, built from the
 * same primitives and copy the app uses. They illustrate — they never invent
 * features the product doesn't have.
 */
import { ArrowRight, Check, CheckCheck, Lock, MessageCircle, ShieldCheck } from "lucide-react";
import type { CSSProperties } from "react";
import { Avatar, Badge, Progress } from "@/components/ui/primitives";
import { DEFAULT_FOLLOW_UP_STAGES, DEFAULT_PATHWAY } from "@/lib/constants";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import m from "./motion.module.css";

/** Journey stages; inside a <Reveal>, stages light up one after another. */
export function JourneyFragment({ lit = 4 }: { lit?: number }) {
  const counts = [12, 9, 14, 8, 6, 11, 5, 3];
  return (
    <ol className="grid gap-2 sm:grid-cols-2" aria-label="Visitor journey stages">
      {DEFAULT_FOLLOW_UP_STAGES.map((st, i) => {
        const state = i < lit ? m.stageLit : i === lit ? m.stageCurrent : "";
        return (
          <li
            key={st.name}
            style={{ "--i": i } as CSSProperties}
            className={cn("group/stage flex items-center gap-3 rounded-lg border border-sand-200 bg-surface px-4 py-3 text-ink shadow-card", m.stage, state)}
          >
            <span className="relative grid size-6 shrink-0 place-items-center rounded-full bg-black/5 text-[11px] font-semibold">
              {i === lit && <span className={cn("absolute inset-0 rounded-full bg-emerald-400", m.ping)} aria-hidden />}
              {i < lit ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{st.name}</span>
            <span className="tabular shrink-0 whitespace-nowrap text-xs opacity-60">{counts[i]}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function TaskFragment() {
  return (
    <div className="rounded-lg border border-sand-200 bg-surface p-5 shadow-card">
      <div className="flex items-center gap-3">
        <Avatar name="Sarah Johnson" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">Follow up Sarah</p>
          <p className="text-[13px] text-sand-500">Assigned to John · WhatsApp</p>
        </div>
        <Badge tone="danger" dot>
          Follow-up overdue
        </Badge>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-sand-100 pt-4 text-[13px]">
        <div>
          <dt className="text-sand-500">Due</dt>
          <dd className="font-medium">December 2</dd>
        </div>
        <div>
          <dt className="text-sand-500">Method</dt>
          <dd className="font-medium">WhatsApp</dd>
        </div>
        <div>
          <dt className="text-sand-500">Status</dt>
          <dd className="font-medium">Pending</dd>
        </div>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        {["Contact", "Reschedule", "Reassign", "Complete"].map((a, i) => (
          <span key={a} className={cn("inline-flex h-8 items-center rounded-sm px-3 text-[13px] font-medium", i === 3 ? "bg-emerald-600 text-white" : "border border-sand-200 bg-surface text-sand-700")}>
            {a}
          </span>
        ))}
      </div>
    </div>
  );
}

const ATTENTION = [
  { tone: "bg-danger", title: "7 overdue follow-ups", detail: "These people are waiting to hear from someone.", people: ["Mary Johnson", "Praise Ekpo", "Tunde Bello"] },
  { tone: "bg-warning", title: "4 care cases requiring action", detail: "Unassigned, urgent, or past their planned next step.", people: ["Grace Okafor", "Kofi Asante"] },
  { tone: "bg-warning", title: "8 new believers are ready for discipleship", detail: "Recent faith decisions who haven't started a pathway yet.", people: ["Ama Owusu", "Daniel Eze", "Joy Obi"] },
  { tone: "bg-sage-400", title: "Sarah's recent engagement has changed", detail: "Not seen in 3+ weeks after attending regularly. Consider checking in.", people: ["Sarah Johnson"] },
];

export function AttentionFragment({ compact }: { compact?: boolean }) {
  return (
    <ul className="flex flex-col gap-3">
      {(compact ? ATTENTION.slice(0, 3) : ATTENTION).map((a) => (
        <li key={a.title} className="flex items-center gap-4 rounded-lg border border-sand-200 bg-surface p-4 shadow-card">
          <span className={cn("h-10 w-1 shrink-0 rounded-full", a.tone)} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-ink">{a.title}</p>
            <p className="mt-0.5 text-[13px] text-sand-600">{a.detail}</p>
            <div className="mt-2.5 flex -space-x-2">
              {a.people.map((p) => (
                <Avatar key={p} name={p} size="xs" className="ring-2 ring-surface" />
              ))}
            </div>
          </div>
          <ArrowRight className="size-4 shrink-0 text-sand-400" />
        </li>
      ))}
    </ul>
  );
}

export function PathwayFragment() {
  const done = 4;
  return (
    <div className="rounded-lg border border-sand-200 bg-surface p-5 shadow-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-sand-400">Pathway</p>
          <p className="mt-1 text-lg font-semibold">{DEFAULT_PATHWAY.name}</p>
        </div>
        <Badge tone="emerald">12 moving through</Badge>
      </div>
      <ol className="mt-4 flex flex-col gap-1">
        {DEFAULT_PATHWAY.steps.map((s, i) => (
          <li key={s} className="flex items-center gap-3 py-1.5 text-sm">
            <span className={cn("grid size-5 place-items-center rounded-full", i < done ? "bg-emerald-600 text-white" : "border border-sand-300 bg-surface")}>
              {i < done && <Check className="size-3" />}
            </span>
            <span className={i < done ? "text-sand-500" : "text-ink"}>
              Week {i + 1}: {s}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex items-center gap-3 border-t border-sand-100 pt-4">
        <Avatar name="Sarah Johnson" size="sm" />
        <div className="flex-1">
          <p className="text-[13px] font-medium">Sarah Johnson · mentor Pastor David</p>
          <Progress value={72} className="mt-1.5" label="Foundations progress" />
        </div>
        <span className="tabular text-xs text-sand-500">72%</span>
      </div>
    </div>
  );
}

export const PRAYER_FLOW = [
  { key: "New", tone: "info", note: "Request received" },
  { key: "Assigned", tone: "neutral", note: "Ruth & the prayer team" },
  { key: "Praying", tone: "emerald", note: "Prayed 9 times" },
  { key: "Follow-up", tone: "warning", note: "Pastor checks in" },
  { key: "Answered", tone: "dark", note: "Testimony shared" },
] as const;

export function PrayerFlowFragment() {
  return (
    <ol className="grid gap-3 sm:grid-cols-5">
      {PRAYER_FLOW.map((s, i) => (
        <li key={s.key} className="relative rounded-lg border border-sand-200 bg-surface p-4 shadow-card">
          <Badge tone={s.tone}>{s.key}</Badge>
          <p className="mt-3 text-[13px] text-sand-600">{s.note}</p>
          {i < PRAYER_FLOW.length - 1 && (
            <ArrowRight className="absolute top-1/2 -right-3 hidden size-4 -translate-y-1/2 rounded-full bg-ivory text-sand-400 sm:block" aria-hidden />
          )}
        </li>
      ))}
    </ol>
  );
}

export function PrayerCardFragment() {
  return (
    <div className="rounded-lg border border-sand-200 bg-surface p-5 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="emerald">Praying</Badge>
        <Badge>Health</Badge>
        <Badge tone="sage">
          <Lock className="size-3" /> Anonymous
        </Badge>
      </div>
      <p className="mt-4 font-serif text-[22px] leading-snug text-ink">“Please pray for my mother&apos;s recovery after surgery this week.”</p>
      <p className="mt-3 text-[13px] text-sand-500">Identity visible only to prayer leaders · Prayed 9 times</p>
      <div className="mt-4 flex gap-2">
        <span className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-600 px-4 text-sm font-medium text-white">
          <Check className="size-4" /> I prayed
        </span>
        <span className="inline-flex h-9 items-center rounded-md border border-sand-200 px-4 text-sm font-medium text-sand-700">Mark answered</span>
      </div>
    </div>
  );
}

export function WhatsAppFragment() {
  const msgs = [
    { me: true, text: "Hi Sarah, welcome to Grace City Church! Thank you for worshipping with us. We'd love to get to know you — reply anytime.", time: "10:02" },
    { me: false, text: "Thank you so much! I really enjoyed the service 😊", time: "10:15" },
    { me: true, text: "Hi Sarah, we wanted to check in and see how you're doing. Is there anything we can pray with you about?", time: "Tue 18:30" },
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-sand-200 bg-[#efeae0] text-ink shadow-card">
      <div className="flex items-center gap-3 bg-emerald-700 px-4 py-3 text-white">
        <Avatar name="Sarah Johnson" size="sm" />
        <div>
          <p className="text-sm font-semibold">Sarah Johnson</p>
          <p className="text-[11px] text-white/70">via your church&apos;s WhatsApp Business number</p>
        </div>
        <MessageCircle className="ml-auto size-5 text-white/80" />
      </div>
      <div className="flex flex-col gap-2 p-4">
        {msgs.map((m, i) => (
          <div key={i} className={cn("max-w-[85%] rounded-lg px-3 py-2 text-[13px] leading-relaxed shadow-sm", m.me ? "self-end bg-[#dcf3dc]" : "self-start bg-surface")}>
            {m.text}
            <span className="mt-1 flex items-center justify-end gap-1 text-[10px] text-sand-500">
              {m.time} {m.me && <CheckCheck className="size-3 text-info" />}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TemplateList() {
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {["Welcome", "Follow-up", "Prayer", "Birthday", "Group reminder", "Discipleship reminder", "Volunteer reminder"].map((t) => (
        <li key={t} className="rounded-md border border-ivory/10 bg-ivory/5 px-3 py-2.5 text-[13px] text-ivory/80">
          {t}
        </li>
      ))}
    </ul>
  );
}

const ROLE_KEYS = ["pastor", "followup_leader", "care_team", "prayer_team", "discipleship_leader", "group_leader"] as const;

export function RolesFragment() {
  return (
    <div className="overflow-hidden rounded-lg border border-sand-200 bg-surface shadow-card">
      <div className="flex items-center gap-3 border-b border-sand-200 px-5 py-4">
        <Avatar name="John Mensah" />
        <div className="flex-1">
          <p className="text-[15px] font-semibold">John</p>
          <p className="text-[13px] text-sand-500">Follow-Up Officer</p>
        </div>
        <Badge tone="emerald">
          <ShieldCheck className="size-3" /> Custom permissions
        </Badge>
      </div>
      <ul className="grid gap-x-6 gap-y-2 px-5 py-4 text-sm sm:grid-cols-2">
        {[
          ["View visitors", true],
          ["Create follow-up", true],
          ["Edit assigned people", true],
          ["Send messages", true],
          ["Complete follow-up", true],
          ["View pastoral notes", false],
          ["View private care cases", false],
          ["View all prayer requests", false],
          ["Manage users", false],
          ["Organization settings", false],
        ].map(([p, ok]) => (
          <li key={p as string} className={cn("flex items-center gap-2", !ok && "text-sand-400")}>
            <span className={cn("grid size-4 place-items-center rounded-full text-[10px]", ok ? "bg-emerald-600 text-white" : "bg-sand-100 text-sand-400")}>{ok ? "✓" : "✕"}</span>
            {p as string}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-1.5 border-t border-sand-100 bg-sand-50 px-5 py-3">
        {ROLE_KEYS.map((k) => (
          <Badge key={k}>{SYSTEM_ROLES[k].name}</Badge>
        ))}
        <Badge tone="emerald">+ Custom role</Badge>
      </div>
    </div>
  );
}

export function TenantsFragment() {
  const churches = [
    { name: "Grace City Church", city: "Lagos", team: ["Admin", "Pastor", "Follow-up team", "Prayer team", "Group leaders"] },
    { name: "Hope Chapel", city: "Accra", team: ["Admin", "Pastor", "Care team"] },
    { name: "Living Word Fellowship", city: "Nairobi", team: ["Admin", "Ministry leaders"] },
  ];
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {churches.map((c) => (
        <div key={c.name} className="rounded-lg border border-ivory/10 bg-ivory/[0.04] p-5 transition-colors duration-300 hover:border-emerald-300/30 hover:bg-ivory/[0.07]">
          <div className="flex items-center gap-2">
            <Lock className="size-3.5 text-emerald-300" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-200/80">Private workspace</span>
          </div>
          <p className="mt-3 text-lg font-semibold text-ivory">{c.name}</p>
          <p className="text-[13px] text-ivory/50">{c.city}</p>
          <ul className="mt-4 flex flex-wrap gap-1.5">
            {c.team.map((t) => (
              <li key={t} className="rounded-full border border-ivory/15 px-2.5 py-1 text-[12px] text-ivory/70">
                {t}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
