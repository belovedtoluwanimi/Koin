"use client";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

const SignedIn = createContext(false);

/** Marketing pages are static, so ask once in the browser whether someone is signed in. */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/session", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { signedIn: false }))
      .then((d: { signedIn?: boolean }) => live && setSignedIn(!!d.signedIn))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return <SignedIn.Provider value={signedIn}>{children}</SignedIn.Provider>;
}

export const useSignedIn = () => useContext(SignedIn);

/** "Register your church" for visitors; "Go to your dashboard" for people already signed in. */
export function RegisterOrDashboard(props: Omit<React.ComponentProps<typeof Button>, "asChild" | "children">) {
  const signedIn = useSignedIn();
  return (
    <Button asChild {...props}>
      <Link href={signedIn ? "/app" : "/signup"}>
        {signedIn ? "Go to your dashboard" : "Register your church"} <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
      </Link>
    </Button>
  );
}
