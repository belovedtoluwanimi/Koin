import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Skeleton } from "./primitives";

/**
 * Page-shaped loading screens: the layout a page is about to show, with soft
 * shimmering placeholders, so a tap feels answered straight away. Used by the
 * workspace's loading.tsx files (Next shows them instantly on navigation).
 */

function Frame({ children, label = "Loading" }: { children: ReactNode; label?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="animate-fade-in" data-testid="page-skeleton">
      {children}
    </div>
  );
}

function Header({ actions = 1, back = false }: { actions?: number; back?: boolean }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-3">
        {back && <Skeleton className="h-3.5 w-24" />}
        <Skeleton className="h-8 w-56 sm:w-72" />
        <Skeleton className="h-3.5 w-64 max-w-[80vw] sm:w-96" />
      </div>
      {actions > 0 && (
        <div className="flex gap-2">
          {Array.from({ length: actions }).map((_, i) => (
            <Skeleton key={i} className={cn("h-10 rounded-md", i === actions - 1 ? "w-32" : "w-24")} />
          ))}
        </div>
      )}
    </div>
  );
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border border-sand-200 bg-surface shadow-card", className)}>{children}</div>;
}

function Row({ i }: { i: number }) {
  const w = ["w-40", "w-32", "w-48", "w-36", "w-44"][i % 5];
  return (
    <div className="flex items-center gap-3 px-5 py-3.5">
      <Skeleton className="size-9 shrink-0 rounded-full" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className={cn("h-3.5", w)} />
        <Skeleton className="h-3 w-24 sm:w-56" />
      </div>
      <Skeleton className="hidden h-5 w-16 rounded-full sm:block" />
      <Skeleton className="hidden h-3 w-14 md:block" />
    </div>
  );
}

function Rows({ count = 8 }: { count?: number }) {
  return (
    <Card className="divide-y divide-sand-100 overflow-hidden">
      {Array.from({ length: count }).map((_, i) => (
        <Row key={i} i={i} />
      ))}
    </Card>
  );
}

function Stats({ count = 4 }: { count?: number }) {
  return (
    <div className={cn("grid gap-4", count === 3 ? "sm:grid-cols-3" : "grid-cols-2 lg:grid-cols-4")}>
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i} className="p-5">
          <Skeleton className="mb-4 h-3 w-24" />
          <Skeleton className="mb-2 h-8 w-16" />
          <Skeleton className="h-3 w-28" />
        </Card>
      ))}
    </div>
  );
}

function SideCard({ lines = 3 }: { lines?: number }) {
  return (
    <Card className="p-5">
      <Skeleton className="mb-4 h-4 w-28" />
      <div className="flex flex-col gap-2.5">
        {Array.from({ length: lines }).map((_, i) => (
          <Skeleton key={i} className={cn("h-3", i % 2 ? "w-2/3" : "w-full")} />
        ))}
      </div>
    </Card>
  );
}

/** The home dashboard: greeting, numbers, "needs attention" and a side column. */
export function DashboardSkeleton() {
  return (
    <Frame>
      <Header actions={0} />
      <Stats />
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-4 w-36" />
          <Rows count={5} />
        </div>
        <div className="flex flex-col gap-6">
          <SideCard lines={4} />
          <SideCard />
        </div>
      </div>
    </Frame>
  );
}

/** A list page: header, tabs/filters, then rows of people or items. */
export function ListSkeleton({ tabs = true, stats = false }: { tabs?: boolean; stats?: boolean }) {
  return (
    <Frame>
      <Header />
      {stats && (
        <div className="mb-6">
          <Stats count={3} />
        </div>
      )}
      {tabs && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Skeleton className="h-10 w-full rounded-md sm:w-72" />
          <Skeleton className="h-8 w-20 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" />
          <Skeleton className="h-8 w-16 rounded-full" />
        </div>
      )}
      <Rows />
    </Frame>
  );
}

/** A record page (a person, case, group, event, service): title, main card and a side column. */
export function DetailSkeleton({ avatar = false }: { avatar?: boolean }) {
  return (
    <Frame>
      <Skeleton className="mb-5 h-3.5 w-24" />
      <div className="mb-6 flex items-center gap-4">
        {avatar && <Skeleton className="size-16 shrink-0 rounded-full" />}
        <div className="flex flex-1 flex-col gap-3">
          <Skeleton className="h-8 w-60" />
          <div className="flex gap-2">
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-5 w-28 rounded-full" />
          </div>
        </div>
        <Skeleton className="hidden h-10 w-32 rounded-md sm:block" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-6">
          <Card className="p-5">
            <Skeleton className="mb-4 h-4 w-32" />
            <Skeleton className="mb-3 h-24 w-full rounded-md" />
            <Skeleton className="h-10 w-36 rounded-md" />
          </Card>
          <Rows count={5} />
        </div>
        <div className="flex flex-col gap-6">
          <SideCard lines={5} />
          <SideCard />
        </div>
      </div>
    </Frame>
  );
}

/** Reports: period tabs, numbers, a chart and tables. */
export function ReportSkeleton() {
  return (
    <Frame>
      <Header actions={2} />
      <div className="mb-6 flex flex-wrap gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-24 rounded-md" />
        ))}
      </div>
      <Stats />
      <Card className="mt-6 p-5">
        <Skeleton className="mb-5 h-4 w-40" />
        <div className="flex h-48 items-end gap-2">
          {[40, 65, 50, 80, 60, 90, 70, 55, 85, 75, 95, 68].map((h, i) => (
            <Skeleton key={i} className="flex-1 rounded-sm" style={{ height: `${h}%` }} />
          ))}
        </div>
      </Card>
      <div className="mt-6">
        <Rows count={4} />
      </div>
    </Frame>
  );
}

/** Settings and forms: labelled sections with fields. */
export function FormSkeleton({ sections = 3 }: { sections?: number }) {
  return (
    <Frame>
      <Header actions={0} />
      <Card className="p-5 sm:p-8">
        {Array.from({ length: sections }).map((_, s) => (
          <div key={s} className="grid gap-6 border-b border-sand-100 py-6 first:pt-0 last:border-0 last:pb-0 md:grid-cols-[240px_1fr]">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-44" />
            </div>
            <div className="flex max-w-md flex-col gap-4">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="flex flex-col gap-2">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-10 w-full rounded-md" />
                </div>
              ))}
              <Skeleton className="h-10 w-32 rounded-md" />
            </div>
          </div>
        ))}
      </Card>
    </Frame>
  );
}
