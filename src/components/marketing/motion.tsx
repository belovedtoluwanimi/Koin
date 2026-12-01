"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import s from "./motion.module.css";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Calls back once when the element scrolls into view. */
function useInView<T extends HTMLElement>(threshold = 0.18) {
  const ref = useRef<T>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced() || !("IntersectionObserver" in window)) {
      const id = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(id);
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, shown] as const;
}

/**
 * Reveals its children when scrolled into view (opacity/transform only — no layout shift).
 * Descendants can key animations off `[data-shown="true"]`.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  variant = "up",
  as: As = "div",
  id,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  variant?: "up" | "fade" | "scale" | "none";
  as?: "div" | "section" | "li" | "ul" | "ol";
  id?: string;
}) {
  const [ref, shown] = useInView<HTMLDivElement>();
  return (
    <As
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ref={ref as any}
      id={id}
      data-shown={shown}
      style={{ "--delay": `${delay}ms` } as CSSProperties}
      className={cn(
        variant !== "none" && s.reveal,
        variant === "fade" && s.revealFade,
        variant === "scale" && s.revealScale,
        className,
      )}
    >
      {children}
    </As>
  );
}

/** Counts up to `value` once visible. Server-renders the final value for no-JS and crawlers. */
export function CountUp({ value, className, duration = 1600 }: { value: number; className?: string; duration?: number }) {
  const [ref, shown] = useInView<HTMLSpanElement>(0.5);
  const [n, setN] = useState(value);
  const started = useRef(false);
  useEffect(() => {
    if (reduced()) return;
    if (!shown) {
      if (!started.current) setN(0);
      return;
    }
    started.current = true;
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      setN(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shown, value, duration]);
  return (
    <span ref={ref} className={cn("tabular inline-block", className)} aria-label={value.toLocaleString()}>
      <span aria-hidden>{n.toLocaleString()}</span>
    </span>
  );
}

/** Gentle scroll parallax on large screens. Transform only. */
export function Parallax({ children, speed = 0.08, className }: { children: ReactNode; speed?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || window.innerWidth < 1024) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const center = r.top + r.height / 2 - window.innerHeight / 2;
      el.style.transform = `translate3d(0, ${(-center * speed).toFixed(1)}px, 0)`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [speed]);
  return (
    <div ref={ref} className={cn("will-change-transform", className)}>
      {children}
    </div>
  );
}
