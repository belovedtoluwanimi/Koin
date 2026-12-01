import Link from "next/link";
import { BookOpen, CircleDot, Flame, HeartHandshake, MessageSquare, Route, Sparkles, UserPlus, Users } from "lucide-react";
import { formatDate, relative } from "@/lib/utils";

type Activity = { id: string; type: string; summary: string; occurredAt: Date; actorName: string | null; personId?: string | null; personName?: string };

function iconFor(type: string) {
  if (type.startsWith("care")) return HeartHandshake;
  if (type.startsWith("prayer")) return Flame;
  if (type.startsWith("discipleship")) return BookOpen;
  if (type.startsWith("group")) return Users;
  if (type === "message") return MessageSquare;
  if (type === "visit") return Sparkles;
  if (type === "person.created") return UserPlus;
  if (type === "journey" || type.startsWith("followup") || type === "assignment") return Route;
  return CircleDot;
}

export function Timeline({ items, hrefFor, showPerson }: { items: Activity[]; hrefFor?: (a: Activity) => string | null; showPerson?: boolean }) {
  return (
    <ol className="relative flex flex-col">
      {items.map((a, i) => {
        const Icon = iconFor(a.type);
        const href = hrefFor?.(a);
        const body = (
          <>
            <span className="text-sm text-ink">
              {showPerson && a.personName && <span className="font-medium">{a.personName} · </span>}
              {a.summary}
            </span>
            <span className="mt-0.5 block text-xs text-sand-500">
              <time dateTime={new Date(a.occurredAt).toISOString()} title={formatDate(a.occurredAt)}>
                {relative(a.occurredAt)}
              </time>
              {a.actorName && <> · {a.actorName}</>}
            </span>
          </>
        );
        return (
          <li key={a.id} className="relative flex gap-3 pb-5 last:pb-0">
            {i < items.length - 1 && <span className="absolute top-8 bottom-1 left-[15px] w-px bg-sand-200" aria-hidden />}
            <span className="grid size-8 shrink-0 place-items-center rounded-full border border-sand-200 bg-surface text-sand-500">
              <Icon className="size-[15px]" strokeWidth={1.8} />
            </span>
            <div className="min-w-0 pt-1">{href ? <Link href={href} className="block hover:opacity-80">{body}</Link> : body}</div>
          </li>
        );
      })}
    </ol>
  );
}
