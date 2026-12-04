"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";

type Workspace = { slug: string; name: string; permissions: string[]; userName: string; userId: string; /** The church's IANA time zone — date-times are entered and shown in it. */ timezone: string; /** Unread counts shown next to menu items, by href. */ badges?: Record<string, number> };
const Ctx = createContext<(Workspace & { href: (p: string) => string; can: (p: string) => boolean }) | null>(null);

export function WorkspaceProvider({ value, children }: { value: Workspace; children: ReactNode }) {
  const v = useMemo(() => {
    const set = new Set(value.permissions);
    return { ...value, href: (p: string) => `/w/${value.slug}${p}`, can: (p: string) => set.has(p) };
  }, [value]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

export function useWorkspace() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return v;
}
