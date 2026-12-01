import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import s from "./motion.module.css";

/** Infinite, CSS-only marquee. Content is duplicated once for a seamless loop; the copy is hidden from assistive tech. */
export function Marquee({ children, reverse, duration = 48, className }: { children: ReactNode; reverse?: boolean; duration?: number; className?: string }) {
  return (
    <div className={cn("overflow-hidden", s.marquee, className)}>
      <div className={cn(s.marqueeTrack, reverse && s.marqueeTrackReverse)} style={{ "--duration": `${duration}s` } as CSSProperties}>
        <div className="flex shrink-0 items-center gap-3 pr-3">{children}</div>
        <div className="flex shrink-0 items-center gap-3 pr-3" aria-hidden>
          {children}
        </div>
      </div>
    </div>
  );
}
