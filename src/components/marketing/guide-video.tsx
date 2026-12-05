import { cn } from "@/lib/utils";

/** A guide video recorded from the real app (public/guide). Loads only when played. */
export function GuideVideo({ slug, title, className }: { slug: string; title: string; className?: string }) {
  return (
    <figure className={cn("overflow-hidden rounded-xl border border-sand-200 bg-ink shadow-card", className)}>
      <video controls preload="none" poster={`/guide/${slug}.jpg`} className="aspect-video w-full" aria-label={`Video: ${title}`} playsInline>
        <source src={`/guide/${slug}.mp4`} type="video/mp4" />
        Your browser can&apos;t play this video. <a href={`/guide/${slug}.mp4`}>Download it</a>.
      </video>
    </figure>
  );
}
