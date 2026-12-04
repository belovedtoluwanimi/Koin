import Link from "next/link";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";
import { COMPANY, LEGAL_UPDATED } from "@/lib/company";

export type LegalSection = { title: string; body: React.ReactNode[] };

/** Shared layout for Terms, Privacy and Refunds: readable, numbered, dated. */
export function LegalPage({ eyebrow, title, lede, sections }: { eyebrow: string; title: React.ReactNode; lede: string; sections: LegalSection[] }) {
  return (
    <>
      <Container className="pt-16 pb-10 sm:pt-24">
        <Eyebrow>{eyebrow}</Eyebrow>
        <Display as="h1" className="mt-6 max-w-3xl">
          {title}
        </Display>
        <Lede className="mt-6">{lede}</Lede>
        <p className="mt-4 text-[13px] text-sand-500">Last updated {LEGAL_UPDATED}</p>
      </Container>
      <Container className="pb-24">
        <ol className="flex max-w-3xl flex-col gap-10">
          {sections.map((s, i) => (
            <li key={s.title}>
              <h2 className="text-lg font-semibold">
                {i + 1}. {s.title}
              </h2>
              <div className="mt-3 flex flex-col gap-3 text-[15px] leading-relaxed text-sand-700">
                {s.body.map((b, j) => (
                  <p key={j}>{b}</p>
                ))}
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-14 max-w-3xl text-[14px] text-sand-600">
          Questions? <Link href="/contact" className="font-medium text-emerald-700 hover:underline">Contact {COMPANY.name}</Link>. See also our{" "}
          <Link href="/terms" className="text-emerald-700 hover:underline">Terms</Link>, <Link href="/privacy" className="text-emerald-700 hover:underline">Privacy policy</Link> and{" "}
          <Link href="/refunds" className="text-emerald-700 hover:underline">Refund policy</Link>.
        </p>
      </Container>
    </>
  );
}

/** "KOIN Technologies Ltd (RC 1234567), 12 Allen Avenue, Ikeja" — whatever has been configured. */
export function CompanyLine() {
  return (
    <>
      {COMPANY.name}
      {COMPANY.registration && ` (${COMPANY.registration})`}
      {COMPANY.address && `, ${COMPANY.address}`}
    </>
  );
}
