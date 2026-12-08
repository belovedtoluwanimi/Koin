"use client";
import { FileUp, Users } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { commitImportAction, previewImportAction } from "@/app/w/[org]/(shell)/people/actions";
import { Button } from "@/components/ui/button";
import { FormMessage, SubmitButton } from "@/components/ui/form";
import { Badge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

type Preview = {
  csv: string;
  valid: number;
  invalid: number;
  duplicates: number;
  rows: { line: number; name: string; email: string; phone: string; errors: string[]; warnings: string[]; groups: string[]; duplicateOf: string | null }[];
};

/** A sample with every column KOIN reads (public/samples). */
const SAMPLE_FILE = "/samples/koin-people-import.csv";

export function ImportWizard({ slug }: { slug: string }) {
  // Remounting the wizard is the simplest way to start another import.
  const [run, setRun] = useState(0);
  return <Wizard key={run} slug={slug} onAgain={() => setRun((n) => n + 1)} />;
}

function Wizard({ slug, onAgain }: { slug: string; onAgain: () => void }) {
  const [preview, previewAction] = useActionState(previewImportAction.bind(null, slug), undefined);
  const [result, commitAction] = useActionState(commitImportAction.bind(null, slug), undefined);
  const data = preview?.data as Preview | undefined;

  if (result?.ok) {
    return (
      <div className="flex flex-col gap-4">
        <FormMessage state={result} />
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={`/w/${slug}/people`}>
              <Users /> View people
            </Link>
          </Button>
          <Button variant="secondary" onClick={onAgain}>
            Import another file
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <form action={previewAction} className="flex flex-col gap-4">
        <FormMessage state={preview?.error ? preview : undefined} />
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-sand-300 bg-sand-50 px-6 py-10 text-center transition-colors hover:border-emerald-400 hover:bg-emerald-50/40">
          <FileUp className="size-6 text-sand-400" />
          <span className="text-sm font-medium">Choose a CSV file</span>
          <span className="max-w-xl text-xs text-sand-500">
            Only first_name is required. KOIN also reads last_name, preferred_name, email, phone, whatsapp_opt_in, sms_opt_in, status, membership_number, gender, date_of_birth, marital_status, wedding_anniversary,
            address, city, first_visit, joined, faith_decision, sunday_school_class, house_fellowship, ministries, tags and notes, plus a column for each of your church&apos;s profile fields (named as in an export). A KOIN export can be imported as is.
          </span>
          <input type="file" name="file" accept=".csv,text/csv" required className="mt-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-ivory" />
        </label>
        <div className="rounded-lg border border-sand-200 bg-surface px-4 py-3 text-[13px] text-sand-600">
          <a href={SAMPLE_FILE} download className="font-medium text-emerald-700 hover:underline">
            Download a sample file
          </a>{" "}
          with every column filled in, and use it as your template.
          <details className="mt-2">
            <summary className="cursor-pointer">How to fill each column</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Dates as YYYY-MM-DD (2026-03-15). If you don&apos;t know the year of a birthday or anniversary, write --MM-DD (--05-12).</li>
              <li>status: visitor, regular, member or inactive (regular if empty).</li>
              <li>gender: female or male. marital_status: single, engaged, married, widowed, divorced or separated.</li>
              <li>whatsapp_opt_in: yes if they agreed to receive WhatsApp messages. sms_opt_in: the same for SMS.</li>
              <li>sunday_school_class and house_fellowship: the exact name of a class or fellowship already in Groups.</li>
              <li>ministries and tags: separate several with ; (Choir;Ushering).</li>
              <li>Phone numbers can be local (0803…) or international (+234803…).</li>
            </ul>
          </details>
        </div>
        <div>
          <SubmitButton variant="secondary" pendingLabel="Checking…">
            Preview import
          </SubmitButton>
        </div>
      </form>

      {data && (
        <div className="flex flex-col gap-4 border-t border-sand-200 pt-6">
          <div className="flex flex-wrap gap-2">
            <Badge tone="emerald">{data.valid} ready to import</Badge>
            {data.duplicates > 0 && <Badge tone="warning">{data.duplicates} already in KOIN</Badge>}
            {data.invalid > 0 && <Badge tone="danger">{data.invalid} need fixing</Badge>}
          </div>
          <div className="max-h-[420px] overflow-auto rounded-lg border border-sand-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-sand-50 text-left text-xs text-sand-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Line</th>
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">Contact</th>
                  <th className="px-3 py-2 font-medium">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-100">
                {data.rows.map((r) => (
                  <tr key={r.line} className={cn(r.errors.length && "bg-danger-soft/30", r.duplicateOf && "bg-warning-soft/30")}>
                    <td className="px-3 py-2 text-sand-500 tabular">{r.line}</td>
                    <td className="px-3 py-2">{r.name || <span className="text-sand-400">—</span>}</td>
                    <td className="hidden px-3 py-2 text-sand-600 sm:table-cell">{r.email || r.phone}</td>
                    <td className="px-3 py-2 text-[13px]">
                      {r.errors.length ? (
                        <span className="text-danger">{r.errors.join("; ")}</span>
                      ) : r.duplicateOf ? (
                        <span className="text-warning">Matches {r.duplicateOf} — skipped</span>
                      ) : (
                        <span className="text-success">
                          Ready{r.groups.length > 0 && <span className="text-sand-600"> · into {r.groups.join(" and ")}</span>}
                        </span>
                      )}
                      {!r.errors.length && !r.duplicateOf && r.warnings.map((w) => (
                        <span key={w} className="mt-0.5 block text-warning">
                          {w}
                        </span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form action={commitAction} className="flex items-center gap-3">
            <input type="hidden" name="csv" value={data.csv} />
            <FormMessage state={result} />
            <SubmitButton disabled={data.valid === 0} pendingLabel="Importing…">
              Import {data.valid} {data.valid === 1 ? "person" : "people"}
            </SubmitButton>
          </form>
        </div>
      )}
    </div>
  );
}
