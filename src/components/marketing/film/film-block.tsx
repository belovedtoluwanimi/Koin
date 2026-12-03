"use client";
import { useSyncExternalStore } from "react";
import { FilmStage } from "./stage";
import { StoryFilm } from "./story-film";
import { SCENES, formatTime } from "./timeline";

const QUERY = "(prefers-reduced-motion: reduce)";
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** The film — or, for people who prefer reduced motion, its storyboard as still frames. */
export function StoryFilmBlock({ className }: { className?: string }) {
  const reduced = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
  return reduced ? <FilmStoryboard className={className} /> : <StoryFilm className={className} />;
}

export function FilmStoryboard({ className }: { className?: string }) {
  return (
    <div id="story-film" className={className} data-testid="film-storyboard">
      <ol className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-4" aria-label="The story of KOIN, in eight frames">
        {SCENES.map((s, i) => (
          <li key={s.id}>
            <div className="overflow-hidden rounded-xl shadow-[0_24px_50px_-30px_rgb(15_20_18/0.5)] ring-1 ring-sand-200">
              <FilmStage t={s.still} captions={false} />
            </div>
            <p className="mt-3 text-[11px] font-semibold tracking-[0.16em] text-emerald-700 uppercase">
              {String(i + 1).padStart(2, "0")} · {s.chapter} <span className="font-normal text-sand-400">· {formatTime(s.start)}</span>
            </p>
            <p className="mt-1.5 font-serif text-[21px] leading-[1.1]">{s.headline}</p>
            <p className="mt-1.5 text-[14px] leading-snug text-sand-600">{s.body}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
