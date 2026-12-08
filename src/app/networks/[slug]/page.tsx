import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmAction, CopyField } from "@/components/admin/kit";
import { AddAdminForm, RenameNetworkForm } from "@/components/networks/forms";
import { KoinLogo } from "@/components/brand/logo";
import { Card } from "@/components/ui/primitives";
import { newJoinLinkAction, removeAdminAction, removeChurchAction } from "@/app/networks/actions";
import { formatMoney } from "@/lib/money";
import { listMyOrganizations, requireUserPage } from "@/server/authz/context";
import { appUrl } from "@/server/email";
import { networkAdminsOf, networkForAdmin, networkOverview, type BranchNumbers } from "@/server/services/networks";

export const metadata: Metadata = { title: "Network", robots: { index: false } };

const n0 = (n: number) => n.toLocaleString("en");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
const money = (g: { currency: string; total: number }[]) => (g.length ? g.map((x) => formatMoney(x.total, x.currency)).join(" + ") : "–");

const COLUMNS: { label: string; hint: string; value: (r: Omit<BranchNumbers, "id" | "name" | "city">) => string }[] = [
  { label: "People", hint: "Everyone in the directory except inactive", value: (r) => n0(r.people) },
  { label: "New this month", hint: "People added this month", value: (r) => n0(r.newPeople) },
  { label: "First-timers", hint: "First visit this month", value: (r) => n0(r.firstTimers) },
  { label: "Last Sunday", hint: "Attendance at last week's services", value: (r) => n0(r.lastWeek) },
  { label: "Average Sunday", hint: "Average over the last 13 weeks", value: (r) => n0(r.averageAttendance) },
  { label: "In a group", hint: "Share of regulars and members in a group", value: (r) => pct(r.groupConnected, r.groupActive) },
  { label: "Open care", hint: "Open care cases", value: (r) => n0(r.careOpen) },
  { label: "Prayer", hint: "New prayer requests this month", value: (r) => n0(r.prayerNew) },
  { label: "Giving", hint: "Recorded giving this month", value: (r) => money(r.giving) },
];

/** A network's dashboard: combined numbers for its churches (counts only), and its settings. Network admins only. */
export default async function NetworkDashboard({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireUserPage(`/networks/${slug}`);
  const n = await networkForAdmin(user.id, slug);
  if (!n) notFound();
  const [{ rows, total }, admins, orgs] = await Promise.all([networkOverview(n), networkAdminsOf(n), listMyOrganizations(user.id)]);
  const ids = { id: n.id, network: n.slug };

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-10">
      <div className="flex items-center justify-between">
        <Link href="/app" aria-label="KOIN">
          <KoinLogo />
        </Link>
        {orgs[0] && (
          <Link href={`/w/${orgs[0].slug}`} className="text-[14px] font-medium text-emerald-700 hover:underline">
            Back to {orgs[0].name} →
          </Link>
        )}
      </div>
      <p className="mt-10 text-[13px] font-medium text-emerald-700">Network</p>
      <h1 className="mt-1 text-[30px] font-semibold tracking-tight">{n.name}</h1>
      <p className="mt-1.5 max-w-2xl text-[15px] text-sand-600">
        Combined numbers for {total.churches} {total.churches === 1 ? "church" : "churches"} this month. Numbers only: names and personal details stay with each church.
      </p>

      <Card className="mt-8 overflow-x-auto" data-testid="network-table">
        <table className="w-full min-w-[900px] text-[14px]">
          <thead>
            <tr className="border-b border-sand-200 text-left text-[12px] text-sand-500">
              <th className="px-4 py-3 font-medium">Church</th>
              {COLUMNS.map((c) => (
                <th key={c.label} title={c.hint} className="px-3 py-3 text-right font-medium">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-sand-100">
                <td className="px-4 py-3">
                  <span className="font-medium text-ink">{r.name}</span>
                  {r.city && <span className="block text-[12px] text-sand-500">{r.city}</span>}
                </td>
                {COLUMNS.map((c) => (
                  <td key={c.label} className="tabular px-3 py-3 text-right">
                    {c.value(r)}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="bg-sand-50 font-semibold" data-testid="network-total">
              <td className="px-4 py-3">All churches</td>
              {COLUMNS.map((c) => (
                <td key={c.label} className="tabular px-3 py-3 text-right">
                  {c.value(total)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </Card>
      <p className="mt-3 flex flex-wrap items-center gap-4 text-[13px] text-sand-500">
        <span>Each church&apos;s month follows its own time zone. Hover a heading to see what it counts.</span>
        <a href={`/networks/${n.slug}/export`} className="inline-flex items-center gap-1.5 font-medium text-emerald-700 hover:underline">
          <Download className="size-4" /> Download (CSV)
        </a>
      </p>

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <h2 className="text-[15px] font-semibold">Add a church</h2>
          <p className="mt-1 mb-4 text-[14px] text-sand-600">
            Send this link to the church&apos;s administrator. They open it while signed in to KOIN, see what the network can see, and agree. Anyone with the link can ask to join, so share it only with your churches.
          </p>
          <CopyField value={appUrl(`/networks/join/${n.joinToken}`)} label="Join link" />
          <div className="mt-4">
            <ConfirmAction
              action={newJoinLinkAction}
              values={ids}
              trigger="Make a new link"
              triggerVariant="secondary"
              title="Make a new link?"
              description="The current link stops working. Churches already in the network stay in it."
              confirmLabel="Make a new link"
              variant="primary"
            />
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="text-[15px] font-semibold">Churches</h2>
          <ul className="mt-3 divide-y divide-sand-100">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-[14px]">
                <span>{r.name}</span>
                <ConfirmAction
                  action={removeChurchAction}
                  values={{ ...ids, orgId: r.id }}
                  trigger="Remove"
                  title={`Remove ${r.name} from the network?`}
                  description="You'll stop seeing its numbers. Its administrators can join again with the link."
                  confirmLabel="Remove"
                />
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="text-[15px] font-semibold">Network admins</h2>
          <p className="mt-1 text-[14px] text-sand-600">They see this page. Add someone already on the team of one of the network&apos;s churches.</p>
          <ul className="mt-3 divide-y divide-sand-100" data-testid="network-admins">
            {admins.map((a) => (
              <li key={a.userId} className="flex items-center justify-between gap-3 py-2.5 text-[14px]">
                <span>
                  {a.name} <span className="text-sand-500">· {a.email}</span>
                </span>
                {admins.length > 1 && (
                  <ConfirmAction
                    action={removeAdminAction}
                    values={{ ...ids, userId: a.userId }}
                    trigger="Remove"
                    title={`Remove ${a.name} as a network admin?`}
                    description="They'll no longer see this network's dashboard. Their access to their own church doesn't change."
                    confirmLabel="Remove"
                  />
                )}
              </li>
            ))}
          </ul>
          <AddAdminForm ids={ids} />
        </Card>

        <Card className="p-5 sm:p-6">
          <h2 className="text-[15px] font-semibold">Name</h2>
          <RenameNetworkForm ids={ids} name={n.name} />
        </Card>
      </div>
    </main>
  );
}
