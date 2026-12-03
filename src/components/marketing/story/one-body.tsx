"use client";
import { useEffect, useRef } from "react";
import { BODY_EDGES, FORMATIONS, MARK_GEOMETRY, clamp01, inOut, lerp } from "../film/timeline";

type Pt = [number, number];
const N = 61;
// Ada (0) sits among the members; the newcomer (60) waits outside, until the body makes room.
const bodyPos = (i: number): Pt => (i === 0 ? [800, 312] : i === 60 ? [1172, 360] : FORMATIONS.body[i - 1]!);
// The film's scattered crowd, squeezed into this art's frame.
const scatter = (i: number): Pt => {
  const [x, y] = FORMATIONS.scatter[i]!;
  return [450 + ((x - 90) / 1420) * 740, 60 + ((y - 70) / 600) * 580];
};
const seg = (p: number, a: number, b: number) => inOut(clamp01((p - a) / (b - a)));

/**
 * Scattered people assemble into one connected body as you scroll — and the
 * body resolves into the KOIN mark, holding the one who was outside.
 * Updates SVG attributes directly (no React renders while scrolling) and
 * publishes progress as `--p` on the [data-scrolly] host for CSS.
 */
export function OneBodyArt({ className }: { className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const el = svg.current;
    const host = el?.closest<HTMLElement>("[data-scrolly]");
    if (!el || !host) return;
    const dots = [...el.querySelectorAll<SVGCircleElement>("[data-dot]")];
    const lines = [...el.querySelectorAll<SVGLineElement>("[data-edge]")];
    const marks = [...el.querySelectorAll<SVGLineElement>("[data-mark-edge]")];
    const solid = el.querySelector<SVGGElement>("[data-solid]")!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const draw = (p: number) => {
      const a = seg(p, 0.04, 0.42); // scattered → body
      const b = seg(p, 0.6, 0.9); // body → mark
      const s = seg(p, 0.9, 0.99); // mark resolves
      const pos: Pt[] = [];
      for (let i = 0; i < N; i++) {
        const st = FORMATIONS.size[i]! - 0.8; // per-dot stagger
        const ai = seg(p, 0.04 + st * 0.12, 0.38 + st * 0.08);
        const bi = seg(p, 0.6 + st * 0.08, 0.86 + st * 0.08);
        const sc = scatter(i);
        const bp = bodyPos(i);
        const mp = FORMATIONS.mark[i]!;
        const x = lerp(lerp(sc[0], bp[0], ai), mp[0], bi);
        const y = lerp(lerp(sc[1], bp[1], ai), mp[1], bi);
        pos.push([x, y]);
        const d = dots[i]!;
        d.setAttribute("cx", x.toFixed(1));
        d.setAttribute("cy", y.toFixed(1));
        const r = i === 60 ? lerp(8, 3.4 * MARK_GEOMETRY.scale, seg(p, 0.7, 0.94)) : lerp(7 * FORMATIONS.size[i]!, 10, b);
        d.setAttribute("r", (r * (1 - s * (i === 60 ? 0 : 1))).toFixed(2));
        d.style.opacity = String(i === 60 ? lerp(0.55, 1, b) : lerp(0.45, 1, a) * (1 - s));
      }
      const n = BODY_EDGES.length;
      BODY_EDGES.forEach(([i, j], k) => {
        const l = lines[k]!;
        const dr = seg(p, 0.18 + (k / n) * 0.3, 0.26 + (k / n) * 0.3);
        const A = pos[i]!,
          B = pos[j]!;
        l.setAttribute("x1", A[0].toFixed(1));
        l.setAttribute("y1", A[1].toFixed(1));
        l.setAttribute("x2", lerp(A[0], B[0], dr).toFixed(1));
        l.setAttribute("y2", lerp(A[1], B[1], dr).toFixed(1));
        l.style.opacity = String(dr * (1 - seg(p, 0.58, 0.66)));
      });
      FORMATIONS.markEdges.forEach(([i, j], k) => {
        const l = marks[k]!;
        l.setAttribute("x1", pos[i]![0].toFixed(1));
        l.setAttribute("y1", pos[i]![1].toFixed(1));
        l.setAttribute("x2", pos[j]![0].toFixed(1));
        l.setAttribute("y2", pos[j]![1].toFixed(1));
        l.style.opacity = String(seg(p, 0.8, 0.9) * (1 - s));
      });
      solid.style.opacity = String(s);
      host.style.setProperty("--p", p.toFixed(4));
    };

    if (reduced) {
      draw(0.5);
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = host.getBoundingClientRect();
      const span = r.height - window.innerHeight;
      draw(span > 0 ? clamp01(-r.top / span) : 0.5);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  const { origin, scale } = MARK_GEOMETRY;
  return (
    <svg ref={svg} viewBox="420 30 800 640" className={className} aria-hidden>
      <defs>
        <radialGradient id="one-body-glow">
          <stop offset="0%" stopColor="var(--color-emerald-300)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--color-emerald-300)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="800" cy="350" r="360" fill="url(#one-body-glow)" />
      <g stroke="var(--color-emerald-600)" strokeOpacity="0.35" strokeWidth="1.4" strokeLinecap="round">
        {BODY_EDGES.map((_, k) => (
          <line key={k} data-edge style={{ opacity: 0 }} />
        ))}
        {FORMATIONS.markEdges.map((_, k) => (
          <line key={k} data-mark-edge style={{ opacity: 0 }} />
        ))}
      </g>
      {Array.from({ length: N }, (_, i) => {
        const tone = FORMATIONS.tone[i]!;
        const fill = i === 0 ? "#c98a2b" : i === 60 ? "var(--color-emerald-500)" : tone < 0.55 ? "var(--color-emerald-600)" : tone < 0.85 ? "var(--color-emerald-400)" : "var(--color-sage-300)";
        const [cx, cy] = scatter(i);
        return <circle key={i} data-dot cx={cx} cy={cy} r={7} fill={fill} style={{ opacity: 0.45 }} />;
      })}
      <g data-solid style={{ opacity: 0 }} transform={`translate(${origin[0]} ${origin[1]}) scale(${scale})`}>
        <rect x="4.5" y="4.5" width="5" height="23" rx="2.5" fill="var(--color-emerald-600)" />
        <path d="M25 6.5C16 7 11 11 11 16s5 9 14 9.5" fill="none" stroke="var(--color-emerald-600)" strokeWidth="5" strokeLinecap="round" />
        <circle cx="21" cy="16" r="3.4" fill="var(--color-emerald-500)" />
      </g>
    </svg>
  );
}
