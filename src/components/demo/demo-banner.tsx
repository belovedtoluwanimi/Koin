import Link from "next/link";
import { Eye } from "lucide-react";
import { leaveDemoAction } from "@/app/(marketing)/demo/actions";

/** Shown across the top of every page of the demo church. */
export function DemoBanner({ name }: { name: string }) {
  return (
    <div
      data-testid="demo-banner"
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-emerald-200 bg-emerald-50 px-4 py-2 text-center text-[13px] text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100"
    >
      <Eye className="size-4" />
      <span>
        You&apos;re looking around a demo church as <strong>{name}</strong>. Nothing you change is saved.
      </span>
      <Link href="/demo" className="font-medium underline underline-offset-2">
        Switch person
      </Link>
      <form action={leaveDemoAction.bind(null, "signup")}>
        <button type="submit" className="font-medium underline underline-offset-2">
          Start your own church
        </button>
      </form>
    </div>
  );
}
