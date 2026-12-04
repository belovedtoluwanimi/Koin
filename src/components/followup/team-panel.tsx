"use client";
import { UserCheck } from "lucide-react";
import { useTransition } from "react";
import { assignAllUnassignedAction } from "@/app/w/[org]/(shell)/follow-up/actions";
import { Button } from "@/components/ui/button";
import { Avatar, Card } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";

type Person = { userId: string; name: string; active: number };

/** The Follow-Up Leader's view of their team: who is carrying how many people, and a button for anyone unassigned. */
export function FollowUpTeamPanel({ slug, leaders, members, unassigned }: { slug: string; leaders: Person[]; members: Person[]; unassigned: number }) {
  const [pending, start] = useTransition();
  const max = Math.max(1, ...members.map((m) => m.active), ...leaders.map((m) => m.active));
  const Row = ({ p, lead }: { p: Person; lead?: boolean }) => (
    <li className="flex items-center gap-3 py-2">
      <Avatar name={p.name} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-medium">
          {p.name} {lead && <span className="text-[12px] font-normal text-sand-500">· Leader</span>}
        </p>
        <div className="mt-1 h-1.5 rounded-full bg-sand-100">
          <div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${(p.active / max) * 100}%` }} />
        </div>
      </div>
      <span className="w-20 text-right text-[13px] text-sand-600">{p.active} active</span>
    </li>
  );
  return (
    <Card className="mb-5 p-5" data-testid="followup-team">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Your follow-up team</h2>
          <p className="text-[13px] text-sand-500">
            New visitors and new members go automatically to the team member with the fewest people. You can reassign anyone from their profile.
          </p>
        </div>
        {unassigned > 0 && (
          <Button
            size="sm"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await assignAllUnassignedAction(slug);
                toast(r?.error ?? r?.message ?? "Done.", r?.error ? "error" : "success");
              })
            }
          >
            <UserCheck /> Assign {unassigned} unassigned
          </Button>
        )}
      </div>
      {leaders.length + members.length === 0 ? (
        <p className="mt-3 text-[14px] text-sand-600">
          No one has the Follow-Up Leader or Follow-Up Team role yet. Invite your follow-up workers in Administration → Team and give them the Follow-Up Team role.
        </p>
      ) : (
        <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
          {leaders.map((p) => (
            <Row key={p.userId} p={p} lead />
          ))}
          {members.map((p) => (
            <Row key={p.userId} p={p} />
          ))}
        </ul>
      )}
    </Card>
  );
}
