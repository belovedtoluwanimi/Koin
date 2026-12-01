/**
 * Original brand art for the marketing site — no stock imagery.
 * The "gathering" motif: scattered people (dots) drift in and settle into an
 * open embrace around the KOIN mark, connected by fine lines.
 */
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import s from "./motion.module.css";

// Deterministic pseudo-random so server and client render identically.
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

type Pt = { x: number; y: number; r: number; tone: number };

function gatheringPoints(): Pt[] {
  const rand = rng(42);
  const pts: Pt[] = [];
  // Three concentric arcs opening to the right, like the arms of the mark.
  const rings = [
    { radius: 118, count: 14, r: 4.2 },
    { radius: 168, count: 18, r: 3.4 },
    { radius: 222, count: 22, r: 2.6 },
  ];
  for (const ring of rings) {
    for (let i = 0; i < ring.count; i++) {
      // angles from 40° to 320° → open on the right
      const a = ((40 + (280 * i) / (ring.count - 1)) * Math.PI) / 180;
      const jitter = (rand() - 0.5) * 14;
      pts.push({
        x: 300 - Math.cos(a) * (ring.radius + jitter),
        y: 300 - Math.sin(a) * (ring.radius + jitter),
        r: ring.r * (0.75 + rand() * 0.5),
        tone: rand(),
      });
    }
  }
  // A few people still arriving on the open side.
  for (let i = 0; i < 6; i++) pts.push({ x: 470 + rand() * 90, y: 230 + rand() * 140, r: 2.2 + rand() * 1.6, tone: rand() });
  return pts;
}

const POINTS = gatheringPoints();
const LINKS: [number, number][] = (() => {
  const out: [number, number][] = [];
  for (let i = 0; i < POINTS.length; i++)
    for (let j = i + 1; j < POINTS.length; j++) {
      const a = POINTS[i]!,
        b = POINTS[j]!;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 58 && out.length < 70) out.push([i, j]);
    }
  return out;
})();

/** `tone="auto"` (default) renders the light art in light mode and the dark art in dark mode. */
export function Gathering({ className, tone = "auto" }: { className?: string; tone?: "light" | "dark" | "auto" }) {
  if (tone === "auto") {
    return (
      <>
        <GatheringArt tone="light" className={cn(className, "dark:hidden")} />
        <GatheringArt tone="dark" className={cn(className, "hidden dark:block")} />
      </>
    );
  }
  return <GatheringArt tone={tone} className={className} />;
}

function GatheringArt({ className, tone }: { className?: string; tone: "light" | "dark" }) {
  const rand = rng(7);
  const dotColors = tone === "dark" ? ["#a9cdb9", "#74ad8f", "#f6f3ec"] : ["#0e5a46", "#3f8a68", "#a7b8a8"];
  const lineColor = tone === "dark" ? "rgba(169,205,185,0.25)" : "rgba(14,90,70,0.16)";
  return (
    <svg viewBox="0 0 600 600" className={cn("overflow-visible", className)} aria-hidden>
      <defs>
        <radialGradient id={`g-${tone}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={tone === "dark" ? "rgba(28,111,81,0.55)" : "rgba(28,111,81,0.18)"} />
          <stop offset="100%" stopColor="rgba(28,111,81,0)" />
        </radialGradient>
      </defs>
      <circle cx="300" cy="300" r="290" fill={`url(#g-${tone})`} />
      {[0, 1.5, 3].map((d) => (
        <circle
          key={d}
          className={s.pulse}
          style={{ "--d": `${2.6 + d}s` } as CSSProperties}
          cx="300"
          cy="300"
          r="90"
          fill="none"
          stroke={tone === "dark" ? "rgba(169,205,185,0.45)" : "rgba(14,90,70,0.22)"}
          strokeWidth="1"
        />
      ))}
      <g>
        {LINKS.map(([i, j], k) => {
          const a = POINTS[i]!,
            b = POINTS[j]!;
          return (
            <line
              key={k}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              pathLength={1}
              className={s.link}
              style={{ "--d": `${1400 + k * 22}ms` } as CSSProperties}
              stroke={lineColor}
              strokeWidth="1"
            />
          );
        })}
      </g>
      <g>
        {POINTS.map((p, i) => {
          const ang = rand() * Math.PI * 2;
          const dist = 160 + rand() * 260;
          return (
            <circle
              key={i}
              className={s.dot}
              cx={p.x}
              cy={p.y}
              r={p.r}
              fill={dotColors[Math.floor(p.tone * dotColors.length)]}
              style={
                {
                  "--dx": `${Math.cos(ang) * dist}px`,
                  "--dy": `${Math.sin(ang) * dist}px`,
                  "--bx": `${(rand() - 0.5) * 8}px`,
                  "--by": `${(rand() - 0.5) * 8}px`,
                  "--d": `${Math.round(rand() * 900)}ms`,
                } as CSSProperties
              }
            />
          );
        })}
      </g>
      {/* The KOIN mark at the centre of the gathering */}
      {/* Position on the outer group; animate the inner one (a CSS transform would override the SVG transform attribute). */}
      <g transform="translate(236 236) scale(4)">
        <g className={s.markIn}>
        <rect x="4.5" y="4.5" width="5" height="23" rx="2.5" fill={tone === "dark" ? "#f6f3ec" : "#0e5a46"} />
        <path d="M25 6.5C16 7 11 11 11 16s5 9 14 9.5" fill="none" stroke={tone === "dark" ? "#f6f3ec" : "#0e5a46"} strokeWidth="5" strokeLinecap="round" />
        <circle cx="21" cy="16" r="3.4" fill={tone === "dark" ? "#a9cdb9" : "#1c6f51"} />
        </g>
      </g>
    </svg>
  );
}

/** Constellation of connected people whose lines draw in when the parent <Reveal> is shown. */
export function Constellation({ className, tone = "auto", seed = 3 }: { className?: string; tone?: "light" | "dark" | "auto"; seed?: number }) {
  if (tone === "auto") {
    return (
      <>
        <ConstellationArt tone="light" seed={seed} className={cn(className, "dark:hidden")} />
        <ConstellationArt tone="dark" seed={seed} className={cn(className, "hidden dark:block")} />
      </>
    );
  }
  return <ConstellationArt tone={tone} seed={seed} className={className} />;
}

function ConstellationArt({ className, tone, seed }: { className?: string; tone: "light" | "dark"; seed: number }) {
  const rand = rng(seed);
  const nodes = Array.from({ length: 16 }, (_, i) => ({ x: 30 + (i % 8) * 120 + rand() * 70, y: 30 + Math.floor(i / 8) * 90 + rand() * 60 }));
  const edges: [number, number][] = [];
  nodes.forEach((a, i) =>
    nodes.forEach((b, j) => {
      if (j > i && Math.hypot(a.x - b.x, a.y - b.y) < 150) edges.push([i, j]);
    }),
  );
  const stroke = tone === "dark" ? "rgba(169,205,185,0.35)" : "rgba(14,90,70,0.22)";
  const fill = tone === "dark" ? "#a9cdb9" : "#0e5a46";
  return (
    <svg viewBox="0 0 1000 220" preserveAspectRatio="xMidYMid slice" className={cn("w-full", className)} aria-hidden>
      {edges.map(([i, j], k) => (
        <line
          key={k}
          x1={nodes[i]!.x}
          y1={nodes[i]!.y}
          x2={nodes[j]!.x}
          y2={nodes[j]!.y}
          pathLength={1}
          className={s.drawOnReveal}
          style={{ "--d": `${k * 60}ms` } as CSSProperties}
          stroke={stroke}
          strokeWidth="1"
        />
      ))}
      {nodes.map((n, i) => (
        <circle
          key={i}
          cx={n.x}
          cy={n.y}
          r={i % 5 === 0 ? 5 : 3}
          fill={fill}
          opacity={i % 5 === 0 ? 1 : 0.6}
          className={s.nodeOnReveal}
          style={{ "--d": `${i * 70}ms` } as CSSProperties}
        />
      ))}
    </svg>
  );
}

/** Soft emerald light field. */
export function LightField({ className, strength = "soft" }: { className?: string; strength?: "soft" | "strong" }) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute rounded-full blur-3xl",
        s.glow,
        strength === "strong" ? "bg-emerald-500/30" : "bg-emerald-300/25",
        className,
      )}
    />
  );
}
