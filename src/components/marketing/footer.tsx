import Link from "next/link";
import { KoinLogo } from "@/components/brand/logo";

export function MarketingFooter() {
  return (
    <footer className="theme-light bg-ink text-ivory">
      <div className="mx-auto max-w-[1200px] px-5 py-16 sm:px-8">
        <div className="grid gap-12 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <KoinLogo tone="light" />
            <p className="mt-5 max-w-xs font-serif text-2xl leading-snug text-ivory/90">Church Connection, made intentional.</p>
            <p className="mt-4 text-sm text-ivory/50">Designed and built by Grove Connect.</p>
          </div>
          {[
            ["Product", [["Overview", "/features"], ["Follow-Up", "/features#follow-up"], ["Care", "/features#care"], ["Prayer", "/features#prayer"], ["Pricing", "/pricing"], ["Guide", "/guide"]]],
            ["Trust", [["Security", "/security"], ["Permissions", "/features#permissions"], ["Multi-church", "/features#multi-church"]]],
            ["Company", [["About KOIN", "/about"], ["Contact", "/contact"], ["Terms", "/terms"], ["Privacy", "/privacy"], ["Refund policy", "/refunds"]]],
          ].map(([title, links]) => (
            <div key={title as string}>
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ivory/40">{title as string}</p>
              <ul className="mt-4 flex flex-col gap-2.5">
                {(links as string[][]).map(([label, href]) => (
                  <li key={href}>
                    <Link href={href!} className="text-sm text-ivory/75 transition-colors hover:text-ivory">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-16 flex flex-col gap-2 border-t border-ivory/10 pt-6 text-xs text-ivory/40 sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} KOIN. All rights reserved.</p>
          <p>Don&apos;t just count people. Know people.</p>
        </div>
      </div>
    </footer>
  );
}
