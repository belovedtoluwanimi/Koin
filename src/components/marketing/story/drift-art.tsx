import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import s from "./story.module.css";

const CLUSTER: [number, number][] = [
  [62, 58],
  [92, 40],
  [96, 78],
  [128, 58],
  [70, 98],
  [124, 98],
  [150, 80],
];
const EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 3],
  [0, 4],
  [2, 4],
  [2, 5],
  [3, 5],
  [3, 6],
  [5, 6],
];

/**
 * A small group of connected people; one quietly drifts away when the parent
 * <Reveal> is shown. `variant` changes which way they go.
 */
export function DriftArt({ variant = 0, className }: { variant?: 0 | 1 | 2; className?: string }) {
  const start = ([[168, 54], [176, 96], [160, 116]] as [number, number][])[variant]!;
  const drift = [
    [92, -18],
    [84, 14],
    [98, 6],
  ][variant]!;
  const tetherTo = [3, 6, 5][variant]!;
  return (
    <svg viewBox="0 0 300 140" className={cn("w-full", className)} aria-hidden>
      <g stroke="var(--color-emerald-600)" strokeOpacity="0.3" strokeWidth="1.2">
        {EDGES.map(([a, b], k) => (
          <line key={k} x1={CLUSTER[a]![0]} y1={CLUSTER[a]![1]} x2={CLUSTER[b]![0]} y2={CLUSTER[b]![1]} />
        ))}
        <line className={s.tether} pathLength={1} x1={CLUSTER[tetherTo]![0]} y1={CLUSTER[tetherTo]![1]} x2={start[0]} y2={start[1]} strokeDasharray="1" />
      </g>
      {CLUSTER.map(([x, y], k) => (
        <circle key={k} cx={x} cy={y} r={k % 3 === 0 ? 6.5 : 5} fill={k % 2 ? "var(--color-emerald-400)" : "var(--color-emerald-600)"} />
      ))}
      <g className={s.drifter} style={{ "--dx": `${drift[0]}px`, "--dy": `${drift[1]}px` } as CSSProperties}>
        <circle className={s.lonely} cx={start[0]} cy={start[1]} r="6" fill="none" stroke="var(--color-sand-400)" strokeWidth="1" />
        <circle cx={start[0]} cy={start[1]} r="6" fill="var(--color-sand-400)" />
      </g>
    </svg>
  );
}
