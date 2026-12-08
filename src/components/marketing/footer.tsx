import { ArrowRight, ArrowUp } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { KoinLogo } from "@/components/brand/logo";

const COLUMNS = [
  ["Product", [["Overview", "/features"], ["Follow-Up", "/features#follow-up"], ["Care", "/features#care"], ["Prayer", "/features#prayer"], ["Pricing", "/pricing"], ["Guide", "/guide"], ["Try the demo", "/demo"]]],
  ["Trust", [["Security", "/security"], ["Permissions", "/features#permissions"], ["Multi-church", "/features#multi-church"]]],
  ["Company", [["About KOIN", "/about"], ["Contact", "/contact"], ["Terms", "/terms"], ["Privacy", "/privacy"], ["Refund policy", "/refunds"]]],
] as const;

/** A little church family: people (dots) and the connections between them. */
const PEOPLE = [
  { x: 40, y: 70, r: 7, c: "#74ad8f" },
  { x: 120, y: 30, r: 5, c: "#f6f3ec" },
  { x: 190, y: 95, r: 9, c: "#1c6f51" },
  { x: 260, y: 40, r: 6, c: "#a9cdb9" },
  { x: 320, y: 120, r: 5, c: "#f6f3ec" },
  { x: 95, y: 150, r: 6, c: "#a7b8a8" },
  { x: 230, y: 175, r: 5, c: "#74ad8f" },
  { x: 345, y: 55, r: 8, c: "#3f8a68" },
  { x: 160, y: 210, r: 4, c: "#f6f3ec" },
  { x: 300, y: 215, r: 6, c: "#a9cdb9" },
];
const LINKS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 7], [2, 4], [0, 5], [5, 2], [2, 6], [6, 8], [6, 9], [4, 9], [4, 7],
];

function Constellation({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 380 240" className={className} aria-hidden>
      {LINKS.map(([a, b], i) => (
        <line
          key={i}
          x1={PEOPLE[a]!.x}
          y1={PEOPLE[a]!.y}
          x2={PEOPLE[b]!.x}
          y2={PEOPLE[b]!.y}
          stroke="#a9cdb9"
          strokeWidth="1.2"
          strokeDasharray="3 5"
          style={{ animation: `koin-glow ${4 + (i % 4)}s ease-in-out ${i * 0.4}s infinite` }}
        />
      ))}
      {PEOPLE.map((p, i) => (
        <g key={i} style={{ animation: `koin-drift ${5 + (i % 3) * 1.5}s ease-in-out ${i * 0.3}s infinite`, "--dx": `${(i % 2 ? -1 : 1) * (3 + (i % 3))}px`, "--dy": `${(i % 3) - 5}px` } as CSSProperties}>
          <circle cx={p.x} cy={p.y} r={p.r + 6} fill={p.c} opacity="0.12" />
          <circle cx={p.x} cy={p.y} r={p.r} fill={p.c} />
        </g>
      ))}
    </svg>
  );
}

export function MarketingFooter() {
  return (
    <footer className="theme-light relative overflow-hidden bg-ink text-ivory">
      {/* A soft emerald glow behind everything. */}
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[900px] -translate-x-1/2 rounded-full bg-emerald-500/20 blur-3xl" />

      <div className="relative mx-auto max-w-[1200px] px-5 sm:px-8">
        {/* The sign-off */}
        <div className="grid items-center gap-10 border-b border-ivory/10 py-16 md:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-ivory/15 bg-ivory/5 px-3 py-1 text-[12px] font-medium tracking-wide text-emerald-200">
              <span className="size-1.5 rounded-full bg-emerald-300" /> Every name matters
            </p>
            <h2 className="mt-5 max-w-xl font-serif text-[34px] leading-[1.1] text-ivory sm:text-[44px]">
              Nobody slips through the{" "}
              <span className="relative whitespace-nowrap text-emerald-200">
                cracks
                <svg viewBox="0 0 120 12" className="absolute -bottom-2 left-0 w-full" aria-hidden preserveAspectRatio="none">
                  <path d="M2 8 C 30 2, 60 12, 118 4" fill="none" stroke="#74ad8f" strokeWidth="3" strokeLinecap="round" />
                </svg>
              </span>
              .
            </h2>
            <p className="mt-5 max-w-md text-[15px] text-ivory/65">Welcome every visitor, follow up on time, and notice who&apos;s missing. Start free in a few minutes.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/signup"
                className="group inline-flex h-11 items-center gap-2 rounded-full bg-emerald-300 px-5 text-sm font-semibold text-emerald-900 shadow-[0_8px_30px_-8px_rgb(116_173_143/0.7)] transition-transform hover:-translate-y-0.5"
              >
                Start with KOIN <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <Link href="/pricing" className="inline-flex h-11 items-center rounded-full border border-ivory/20 px-5 text-sm font-medium text-ivory/85 transition-colors hover:border-ivory/50 hover:text-ivory">
                See pricing
              </Link>
            </div>
          </div>
          <Constellation className="mx-auto w-full max-w-[420px]" />
        </div>

        {/* Links */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:gap-12">
          <div className="col-span-2 md:col-span-1">
            <KoinLogo tone="light" />
            <p className="mt-5 max-w-xs font-serif text-2xl leading-snug text-ivory/90">Church Connection, made intentional.</p>
            <p className="mt-4 text-sm text-ivory/50">Designed and built by Grove Connect.</p>
          </div>
          {COLUMNS.map(([title, links]) => (
            <div key={title}>
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-emerald-200/70">{title}</p>
              <ul className="mt-4 flex flex-col gap-2.5">
                {links.map(([label, href]) => (
                  <li key={href}>
                    <Link href={href} className="group inline-flex items-center gap-2 text-sm text-ivory/70 transition-colors hover:text-ivory">
                      <span className="size-1.5 scale-0 rounded-full bg-emerald-300 transition-transform group-hover:scale-100" aria-hidden />
                      <span className="-ml-3.5 transition-[margin] group-hover:ml-0">{label}</span>
                      <ArrowRight className="size-3 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* The last line */}
        <div className="flex flex-col gap-3 border-t border-ivory/10 py-6 text-xs text-ivory/45 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} KOIN. All rights reserved.</p>
          <p className="flex items-center gap-1.5">
            <span className="inline-block origin-[70%_70%]" style={{ animation: "koin-wave 2.6s ease-in-out 1s infinite" }} aria-hidden>
              👋
            </span>
            Don&apos;t just count people. Know people.
          </p>
          <a href="#" className="group inline-flex items-center gap-1.5 text-ivory/60 transition-colors hover:text-ivory">
            Back to top
            <span className="grid size-6 place-items-center rounded-full border border-ivory/20 transition-transform group-hover:-translate-y-0.5">
              <ArrowUp className="size-3" />
            </span>
          </a>
        </div>
      </div>

      {/* A giant wordmark peeking up from the bottom edge. */}
      <p
        aria-hidden
        className="pointer-events-none -mb-[0.32em] select-none bg-gradient-to-b from-ivory/[0.13] to-transparent bg-clip-text text-center font-serif text-[30vw] leading-[0.8] font-semibold tracking-tight text-transparent sm:text-[24vw]"
      >
        KOIN
      </p>
    </footer>
  );
}
