import Link from "next/link";
import { KoinMark } from "@/components/brand/logo";

export function ChurchHeader({ slug, name, logoFileId, city, href }: { slug: string; name: string; logoFileId: string | null; city?: string | null; href?: string }) {
  return (
    <Link href={href ?? `/c/${slug}`} className="flex items-center gap-3">
      {logoFileId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/files/${logoFileId}`} alt="" className="size-11 rounded-lg object-cover ring-1 ring-sand-200" />
      ) : (
        <span className="grid size-11 place-items-center rounded-lg bg-ink text-ivory">
          <KoinMark className="size-5" />
        </span>
      )}
      <span className="min-w-0">
        <span className="block truncate text-[16px] font-semibold text-ink">{name}</span>
        {city && <span className="block text-[13px] text-sand-500">{city}</span>}
      </span>
    </Link>
  );
}

export function PoweredBy() {
  return (
    <p className="flex items-center justify-center gap-1.5 text-[12px] text-sand-400">
      <KoinMark className="size-3" /> Powered by KOIN · Your details are only shared with your church&apos;s team.
    </p>
  );
}
