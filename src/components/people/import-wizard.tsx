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
  rows: { line: number; name: string; email: string; phone: string; errors: string[]; duplicateOf: string | null }[];
};

const SAMPLE = "first_name,last_name,email,phone,status,date_of_birth,city,tags\nSarah,Johnson,sarah@example.com,+2348031234567,member,1994-05-12,Lekki,choir;volunteer";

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
          <span className="text-xs text-sand-500">Columns: first_name (required), last_name, email, phone, status, date_of_birth, city, first_visit, joined, tags (separated by ;). A KOIN export can be imported as is.</span>
          <input type="file" name="file" accept=".csv,text/csv" required className="mt-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-ink file:px-3 file:py-1.5 file:text-ivory" />
        </label>
        <details className="text-[13px] text-sand-600">
          <summary className="cursor-pointer">See an example file</summary>
          <pre className="mt-2 overflow-x-auto rounded-md bg-sand-100 p-3 text-xs">{SAMPLE}</pre>
        </details>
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
                        <span className="text-success">Ready</span>
                      )}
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
