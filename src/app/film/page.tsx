import { ArrowLeft, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { KoinLogo } from "@/components/brand/logo";
import { StoryFilmBlock } from "@/components/marketing/film/film-block";
import { FilmRender } from "@/components/marketing/film/story-film";
import { FILM_SRC } from "@/components/marketing/film/timeline";

export const metadata: Metadata = {
  title: "The story of KOIN",
  description: "A short film: one person's journey from a first visit to the heart of a church fellowship.",
  robots: { index: false },
};

/**
 * Watch page for the story film. With ?render=1 it becomes the full-bleed,
 * controls-free stage that scripts/render-story.ts records frame by frame.
 */
export default async function FilmPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  if (sp.render === "1") {
    const theme = sp.theme === "dark" ? "dark" : sp.theme === "light" ? "light" : undefined;
    return <FilmRender theme={theme} />;
  }
  return (
    <main className="min-h-dvh bg-ivory px-5 py-6 text-ink sm:px-8">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between">
        <Link href="/" aria-label="KOIN home">
          <KoinLogo />
        </Link>
        <Link href="/" className="inline-flex items-center gap-1.5 text-[14px] text-sand-600 hover:text-ink">
          <ArrowLeft className="size-4" /> Back to the site
        </Link>
      </div>
      <div className="mx-auto mt-8 max-w-[1200px]">
        <h1 className="font-serif text-[36px] leading-none sm:text-[48px]">The story of KOIN</h1>
        <StoryFilmBlock className="mt-6" />
        <a href={FILM_SRC} download className="mt-6 inline-flex items-center gap-2 text-[14px] font-medium text-emerald-700 hover:underline">
          <Download className="size-4" /> Download the film (MP4)
        </a>
      </div>
    </main>
  );
}
