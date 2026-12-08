import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle, Section, Tile } from "@/components/member/bits";
import { ProfileChangeForm, SignOut } from "@/components/member/forms";
import { memberProfile, EDITABLE } from "@/server/member/data";
import { requireMember } from "@/server/member/page";

export const metadata: Metadata = { title: "Me" };

export default async function MemberMePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await requireMember(slug);
  const { person, memberNumber, household, pending } = await memberProfile(m);
  const rows: [string, string | null][] = [
    ["Name", `${person.firstName} ${person.lastName ?? ""}`.trim()],
    ["Preferred name", person.preferredName],
    ["Phone", person.phone],
    ["Email", person.email],
    ["Address", person.address],
    ["City", person.city],
  ];
  return (
    <>
      <PageTitle>Me</PageTitle>
      <Tile>
        <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2 text-[15px]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-sand-500">{k}</dt>
              <dd>{v || <span className="text-sand-400">—</span>}</dd>
            </div>
          ))}
          {memberNumber && (
            <div className="contents">
              <dt className="text-sand-500">Member no.</dt>
              <dd className="tabular">{memberNumber}</dd>
            </div>
          )}
        </dl>
      </Tile>
      {pending && (
        <p className="mt-3 rounded-md bg-info-soft px-4 py-3 text-[14px] text-info" data-testid="pending-changes">
          Waiting for the church office to check:{" "}
          {pending.changes.map((c) => `${EDITABLE[c.field as keyof typeof EDITABLE] ?? c.field} → ${c.to ?? "(blank)"}`).join("; ")}
        </p>
      )}
      <div className="mt-4">
        <ProfileChangeForm slug={slug} person={person} householdAddress={household ? household.address : undefined} />
      </div>

      <Section title="My household">
        {household ? (
          <Tile>
            <p className="font-semibold">{household.name}</p>
            {household.address && <p className="text-[14px] text-sand-600">{household.address}</p>}
            <ul className="mt-2 flex flex-col gap-1 text-[15px]">
              {household.members.map((h) => (
                <li key={h.id}>
                  {h.preferredName || h.firstName} {h.lastName} <span className="text-[13px] text-sand-500">· {h.role}</span>
                </li>
              ))}
            </ul>
          </Tile>
        ) : (
          <p className="text-[15px] text-sand-500">Your household isn&apos;t set up yet. Tell the church office who lives with you, using “Anything else?” above.</p>
        )}
      </Section>

      <Section title="My giving">
        <Link href={`/m/${slug}/giving`} className="text-[15px] font-medium text-emerald-700 hover:underline">
          See what I&apos;ve given and download a statement
        </Link>
      </Section>

      <div className="mt-10">
        <SignOut slug={slug} />
      </div>
    </>
  );
}
