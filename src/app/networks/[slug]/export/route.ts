import { getSessionUser } from "@/server/auth/session";
import { networkForAdmin, networkOverview } from "@/server/services/networks";

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The network dashboard's numbers as CSV (network admins only). Counts only, no personal data. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const user = await getSessionUser();
  const n = user ? await networkForAdmin(user.id, (await params).slug) : null;
  if (!n) return new Response("Not found", { status: 404 });
  const { rows, total } = await networkOverview(n);
  const currencies = [...new Set(total.giving.map((g) => g.currency))].sort();
  const head = ["Church", "City", "People", "New this month", "First-timers this month", "Last Sunday", "Average Sunday (13 weeks)", "In a group", "Regulars and members", "Open care cases", "New prayer requests", ...currencies.map((c) => `Giving this month (${c})`)];
  const line = (name: string, city: string, r: (typeof rows)[number] | typeof total) =>
    [name, city, r.people, r.newPeople, r.firstTimers, r.lastWeek, r.averageAttendance, r.groupConnected, r.groupActive, r.careOpen, r.prayerNew, ...currencies.map((c) => ((r.giving.find((g) => g.currency === c)?.total ?? 0) / 100).toFixed(2))]
      .map(cell)
      .join(",");
  const csv = [head.map(cell).join(","), ...rows.map((r) => line(r.name, r.city ?? "", r)), line("All churches", "", total)].join("\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${n.slug}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
