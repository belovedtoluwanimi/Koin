import { existsSync } from "node:fs";
import { join } from "node:path";
import { Lock } from "lucide-react";
import Image from "next/image";
import type React from "react";
import type { ReactNode } from "react";
import { KoinMark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

/*
 * Real screenshots of the KOIN app (fictional demo data), captured from the
 * running product by scripts/capture-screens.mjs. Falls back to a quiet frame
 * when a capture is missing.
 */

const SIZES: Record<string, [number, number]> = { desktop: [1440, 900], mobile: [390, 844] };
const has = (name: string) => existsSync(join(process.cwd(), "public", "screens", `${name}.png`));

type ImgProps = Omit<React.ComponentProps<typeof Image>, "src">;

/**
 * The light capture in light mode, the dark capture (<name>-dark.png, made with
 * THEME=dark node scripts/capture-screens.mjs) in dark mode. CSS-only switch, so
 * pages stay static.
 */
function ThemedShot({ name, alt, className, priority, ...props }: ImgProps & { name: string }) {
  if (!has(`${name}-dark`)) return <Image src={`/screens/${name}.png`} alt={alt} className={className} priority={priority} {...props} />;
  return (
    <>
      <Image src={`/screens/${name}.png`} alt={alt} className={cn(className, "dark:hidden")} priority={priority} {...props} />
      <Image src={`/screens/${name}-dark.png`} alt={alt} className={cn(className, "hidden dark:block")} {...props} />
    </>
  );
}

function Missing({ ratio, alt }: { ratio: string; alt: string }) {
  return (
    <div className="grid place-items-center bg-sand-50 text-sand-300" style={{ aspectRatio: ratio }} role="img" aria-label={alt}>
      <KoinMark className="size-10" />
    </div>
  );
}

/** Browser chrome with a URL pill. */
export function BrowserFrame({ children, url = "koin.app", className }: { children: ReactNode; url?: string; className?: string }) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[14px] border border-sand-200/90 bg-surface shadow-[0_50px_100px_-40px_rgb(15_20_18/0.45),0_18px_40px_-24px_rgb(15_20_18/0.25),0_0_0_1px_rgb(255_255_255/0.6)_inset]",
        className,
      )}
    >
      <div className="flex h-9 items-center gap-1.5 border-b border-sand-200 bg-gradient-to-b from-sand-50 to-sand-100/70 px-3.5">
        <span className="size-2.5 rounded-full bg-[#e8a89d]" />
        <span className="size-2.5 rounded-full bg-[#e8cf8f]" />
        <span className="size-2.5 rounded-full bg-[#a9cdb9]" />
        <span className="mx-auto flex h-6 max-w-[60%] min-w-0 items-center gap-1.5 rounded-md bg-surface/90 px-3 text-[11px] text-sand-500 ring-1 ring-sand-200">
          <Lock className="size-3 shrink-0 text-emerald-600" />
          <span className="truncate">{url}</span>
        </span>
        <span className="w-[42px]" aria-hidden />
      </div>
      {children}
    </div>
  );
}

export function Screenshot({
  name,
  alt,
  label,
  className,
  priority,
  bare,
}: {
  name: string;
  alt: string;
  label?: string;
  className?: string;
  priority?: boolean;
  bare?: boolean;
}) {
  const [w, h] = SIZES.desktop!;
  const body = has(name) ? (
    <ThemedShot name={name} alt={alt} width={w} height={h} priority={priority} className="block h-auto w-full" sizes="(min-width: 1200px) 1100px, 100vw" />
  ) : (
    <Missing ratio={`${w}/${h}`} alt={alt} />
  );
  if (bare) return <div className={cn("overflow-hidden", className)}>{body}</div>;
  return (
    <BrowserFrame url={label ? `koin.app · ${label}` : undefined} className={className}>
      {body}
    </BrowserFrame>
  );
}

/**
 * A zoomed-in crop of a real screenshot. Coordinates are in the 1440×900
 * capture's pixels. Purely visual: a scaled image inside an overflow window.
 */
export function ShotCrop({
  name,
  alt,
  x,
  y,
  w,
  h,
  className,
  frame = "card",
}: {
  name: string;
  alt: string;
  x: number;
  y: number;
  w: number;
  h: number;
  className?: string;
  frame?: "card" | "browser" | "none";
}) {
  const [W, H] = SIZES.desktop!;
  const inner = has(name) ? (
    <div className="relative w-full overflow-hidden bg-surface" style={{ aspectRatio: `${w}/${h}` }}>
      <ThemedShot
        name={name}
        alt={alt}
        width={W}
        height={H}
        sizes="(min-width: 1024px) 900px, 100vw"
        className="absolute max-w-none"
        style={{ width: `${(W / w) * 100}%`, height: "auto", left: `${(-x / w) * 100}%`, top: `${(-y / h) * 100}%` }}
      />
    </div>
  ) : (
    <Missing ratio={`${w}/${h}`} alt={alt} />
  );
  if (frame === "browser") return <BrowserFrame className={className}>{inner}</BrowserFrame>;
  if (frame === "none") return <div className={cn("overflow-hidden", className)}>{inner}</div>;
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-sand-200 bg-surface shadow-[0_40px_80px_-36px_rgb(15_20_18/0.45),0_10px_24px_-16px_rgb(15_20_18/0.25)]",
        className,
      )}
    >
      {inner}
    </div>
  );
}

export function PhoneShot({ name, alt, className, priority }: { name: string; alt: string; className?: string; priority?: boolean }) {
  const [w, h] = SIZES.mobile!;
  return (
    <div
      className={cn(
        "theme-light relative rounded-[40px] bg-ink p-[7px] shadow-[0_50px_90px_-30px_rgb(15_20_18/0.55),0_0_0_1px_rgb(255_255_255/0.08)_inset]",
        className,
      )}
    >
      <span className="absolute top-[15px] left-1/2 z-10 h-[18px] w-[30%] -translate-x-1/2 rounded-full bg-ink" aria-hidden />
      <div className="overflow-hidden rounded-[33px] bg-surface">
        {has(name) ? (
          <ThemedShot name={name} alt={alt} width={w} height={h} priority={priority} className="block h-auto w-full" sizes="320px" />
        ) : (
          <Missing ratio={`${w}/${h}`} alt={alt} />
        )}
      </div>
    </div>
  );
}
