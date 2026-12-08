"use client";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { KoinLogo } from "@/components/brand/logo";
import { DASHBOARD_LINK, useSignedIn } from "@/components/marketing/session";
import { ThemeSwitcher, ThemeToggle } from "@/components/theme/theme-switcher";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/features", label: "Features" },
  { href: "/pricing", label: "Pricing" },
  { href: "/security", label: "Security" },
  { href: "/guide", label: "Guide" },
  { href: "/demo", label: "Demo" },
  { href: "/about", label: "About" },
];

export function MarketingNav() {
  const [open, setOpen] = useState(false);
  const signedIn = useSignedIn();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header
      className={cn(
        "sticky top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300",
        scrolled || open ? "border-b border-sand-200/70 bg-ivory/85 backdrop-blur-md" : "border-b border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-8 px-5 sm:px-8">
        <Link href="/" aria-label="KOIN home" className="shrink-0">
          <KoinLogo />
        </Link>
        <nav aria-label="Main" className="hidden flex-1 md:block">
          <ul className="flex items-center gap-7">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-[14px] text-sand-700 transition-colors hover:text-ink">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto hidden items-center gap-2 md:flex">
          <ThemeToggle />
          {signedIn ? (
            <Button asChild variant="dark" size="sm" className="h-9 px-4">
              <Link href="/app" {...DASHBOARD_LINK}>Go to your dashboard</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/login">Sign in</Link>
              </Button>
              <Button asChild variant="dark" size="sm" className="h-9 px-4">
                <Link href="/signup">Start with KOIN</Link>
              </Button>
            </>
          )}
        </div>
        <button
          type="button"
          className="ml-auto grid size-11 place-items-center rounded-md text-ink md:hidden"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open && (
        <div id="mobile-menu" className="h-[calc(100dvh-4rem)] overflow-y-auto border-t border-sand-200 bg-ivory px-5 pt-4 pb-10 md:hidden">
          <ul className="flex flex-col">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} onClick={() => setOpen(false)} className="block border-b border-sand-200 py-4 font-serif text-3xl text-ink">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex items-center justify-between">
            <span className="text-[14px] text-sand-600">Appearance</span>
            <ThemeSwitcher compact />
          </div>
          <div className="mt-8 flex flex-col gap-3">
            {signedIn ? (
              <Button asChild size="lg" variant="dark">
                <Link href="/app" {...DASHBOARD_LINK}>Go to your dashboard</Link>
              </Button>
            ) : (
              <>
                <Button asChild size="lg" variant="dark">
                  <Link href="/signup">Start with KOIN</Link>
                </Button>
                <Button asChild size="lg" variant="secondary">
                  <Link href="/login">Sign in</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
