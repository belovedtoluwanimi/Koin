import { Avatar, Card } from "@/components/ui/primitives";
import { TASK_OUTCOMES } from "@/lib/constants";
import { cn } from "@/lib/utils";

type Row = {
  userId: string;
  name: string;
  journeys: number;
  open: number;
  overdue: number;
  escalated: number;
  completed: number;
  reached: number;
  results: Record<string, number>;
};

const outcomeLabel = (key: string) => TASK_OUTCOMES.find((o) => o.key === key)?.label ?? "No outcome recorded";

/** Each person's follow-up workload, and how the last 30 days went. For follow-up leaders. */
export function TeamReport({ rows }: { rows: Row[] }) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <caption className="px-5 pt-4 pb-2 text-left text-[13px] text-sand-500">Open work today; completed follow-ups over the last 30 days.</caption>
        <thead>
          <tr className="border-b border-sand-100 text-left text-xs font-medium text-sand-500">
            <th scope="col" className="px-5 py-2.5 font-medium">Team member</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Journeys</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Open tasks</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Overdue</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Escalated</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Completed</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Reached</th>
            <th scope="col" className="px-5 py-2.5 font-medium">How they went</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.userId} className="border-b border-sand-100 last:border-0">
              <th scope="row" className="px-5 py-3 text-left font-medium">
                <span className="flex items-center gap-2.5">
                  <Avatar name={r.name} size="sm" />
                  {r.name}
                </span>
              </th>
              <td className="px-3 py-3 text-right tabular">{r.journeys}</td>
              <td className="px-3 py-3 text-right tabular">{r.open}</td>
              <td className={cn("px-3 py-3 text-right tabular", r.overdue > 0 && "font-semibold text-danger")}>{r.overdue}</td>
              <td className={cn("px-3 py-3 text-right tabular", r.escalated > 0 && "font-semibold text-danger")}>{r.escalated}</td>
              <td className="px-3 py-3 text-right tabular">{r.completed}</td>
              <td className="px-3 py-3 text-right tabular">{r.completed ? `${Math.round((r.reached / r.completed) * 100)}%` : "—"}</td>
              <td className="px-5 py-3 text-[13px] text-sand-600">
                {Object.keys(r.results).length === 0
                  ? "—"
                  : Object.entries(r.results)
                      .sort((a, b) => b[1] - a[1])
                      .map(([k, n]) => `${outcomeLabel(k)} ${n}`)
                      .join(" · ")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
