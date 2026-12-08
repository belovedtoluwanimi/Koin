import type { Metadata } from "next";
import { LanguagePicker } from "@/components/language-picker";
import { PageTitle, Section, Tile } from "@/components/member/bits";
import { ProfileChangeForm, SignOut } from "@/components/member/forms";
import { memberProfile, EDITABLE } from "@/server/member/data";
import { getT } from "@/i18n/server";
import type { MessageKey } from "@/i18n/messages/en";
import { memberChurch } from "@/server/member/auth";
import { requireMember } from "@/server/member/page";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await memberChurch((await params).slug);
  return { title: (await getT(c?.language))("member.nav.me") };
}

const FIELD_LABELS: Record<keyof typeof EDITABLE, MessageKey> = {
  preferredName: "member.me.preferredName",
  phone: "form.phone",
  email: "form.email",
  address: "form.address",
  city: "form.city",
  householdAddress: "member.me.householdAddress",
};

export default async function MemberMePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await requireMember(slug);
  const [{ person, memberNumber, household, pending }, t] = await Promise.all([memberProfile(m), getT(m.church.language)]);
  const rows: [string, string | null][] = [
    [t("member.me.name"), `${person.firstName} ${person.lastName ?? ""}`.trim()],
    [t("member.me.preferredName"), person.preferredName],
    [t("form.phone"), person.phone],
    [t("form.email"), person.email],
    [t("form.address"), person.address],
    [t("form.city"), person.city],
  ];
  const fieldLabel = (f: string) => (f in FIELD_LABELS ? t(FIELD_LABELS[f as keyof typeof EDITABLE]) : f);
  return (
    <>
      <PageTitle>{t("member.nav.me")}</PageTitle>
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
              <dt className="text-sand-500">{t("member.me.memberNo")}</dt>
              <dd className="tabular">{memberNumber}</dd>
            </div>
          )}
        </dl>
      </Tile>
      {pending && (
        <p className="mt-3 rounded-md bg-info-soft px-4 py-3 text-[14px] text-info" data-testid="pending-changes">
          {t("member.me.pending")}{" "}
          {pending.changes.map((c) => `${fieldLabel(c.field)} → ${c.to ?? t("member.me.blank")}`).join("; ")}
        </p>
      )}
      <div className="mt-4">
        <ProfileChangeForm slug={slug} person={person} householdAddress={household ? household.address : undefined} />
      </div>

      <Section title={t("member.me.household")}>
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
          <p className="text-[15px] text-sand-500">{t("member.me.noHousehold")}</p>
        )}
      </Section>

      <Section title={t("lang.label")}>
        <LanguagePicker className="text-[15px]" />
      </Section>

      <div className="mt-10">
        <SignOut slug={slug} />
      </div>
    </>
  );
}
