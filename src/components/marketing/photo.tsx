import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Real photography (see public/marketing/photos/CREDITS.md). Rounded, softly
 * shadowed, with a slow zoom on hover. `position` sets the focal point.
 */
export function Photo({
  name,
  alt,
  className,
  sizes = "(min-width: 1024px) 40vw, 100vw",
  position = "center",
  priority,
  caption,
  rounded = "rounded-2xl",
}: {
  name: string;
  alt: string;
  className?: string;
  sizes?: string;
  position?: string;
  priority?: boolean;
  caption?: ReactNode;
  rounded?: string;
}) {
  return (
    <figure className={cn("group relative overflow-hidden bg-sand-200 shadow-[0_40px_80px_-40px_rgb(15_20_18/0.5)]", rounded, className)}>
      <Image
        src={`/marketing/photos/${name}.jpg`}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        className="object-cover transition-transform duration-[1600ms] ease-out group-hover:scale-[1.04]"
        style={{ objectPosition: position }}
      />
      {caption && (
        <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent px-5 pt-16 pb-4 text-[14px] leading-snug text-white">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
