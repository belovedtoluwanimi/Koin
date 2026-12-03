"use client";
import { Download, Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import { cn } from "@/lib/utils";
import { LiveScore } from "./score";
import { FilmCaption, FilmStage } from "./stage";
import { DURATION, FILM_SRC, SCENES, formatTime, sceneAt } from "./timeline";

const POSTER_T = SCENES[2]!.still;

declare global {
  interface Window {
    __film?: { duration: number; fps: number; seek: (t: number) => Promise<void>; scenes: { chapter: string; start: number; end: number }[] };
  }
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** Full-bleed, controls-free stage driven frame by frame by scripts/render-story.ts. */
export function FilmRender({ theme }: { theme?: "light" | "dark" }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    window.__film = {
      duration: DURATION,
      fps: 30,
      scenes: SCENES.map(({ chapter, start, end }) => ({ chapter, start, end })),
      seek: async (v: number) => {
        flushSync(() => setT(v));
        await nextFrame();
        await nextFrame();
      },
    };
    return () => {
      delete window.__film;
    };
  }, []);
  return <FilmStage t={t} theme={theme} className="h-dvh w-screen" />;
}

/**
 * The KOIN story as a motion-designed film with a real video player around it:
 * poster, play/pause, scrubbing with scene markers, chapters, sound toggle,
 * fullscreen, replay and keyboard control. Under prefers-reduced-motion the
 * page renders <FilmStoryboard> instead (see story-film-section).
 */
export function StoryFilm({ className, id = "story-film" }: { className?: string; id?: string }) {
  const [t, setT] = useState(POSTER_T);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [idle, setIdle] = useState(false);
  const [full, setFull] = useState(false);
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null);
  const tRef = useRef(t);
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const score = useRef<LiveScore | null>(null);
  const idleTimer = useRef<number | undefined>(undefined);
  const dragging = useRef(false);

  const seek = useCallback((v: number) => {
    const c = Math.max(0, Math.min(DURATION, v));
    tRef.current = c;
    setT(c);
  }, []);

  const play = useCallback(() => {
    if (!started || tRef.current >= DURATION - 0.05) seek(0);
    setStarted(true);
    setPlaying(true);
  }, [started, seek]);
  const pause = useCallback(() => setPlaying(false), []);
  const toggle = useCallback(() => (playing ? pause() : play()), [playing, pause, play]);

  // The clock.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      if (!dragging.current) {
        const next = Math.min(DURATION, tRef.current + dt);
        tRef.current = next;
        setT(next);
        if (next >= DURATION) {
          setPlaying(false);
          return;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // Sound follows the scenes; silent unless the viewer turns it on.
  useEffect(() => {
    if (!score.current && !muted) score.current = new LiveScore();
    score.current?.update(t, playing && !muted);
  }, [t, playing, muted]);
  useEffect(() => () => score.current?.dispose(), []);

  // Pause when scrolled away or the tab is hidden.
  useEffect(() => {
    const el = root.current;
    if (!el || !playing) return;
    const io = new IntersectionObserver(([e]) => {
      if (e && e.intersectionRatio < 0.2 && !document.fullscreenElement) setPlaying(false);
    }, { threshold: [0, 0.2] });
    io.observe(el);
    const vis = () => document.hidden && setPlaying(false);
    document.addEventListener("visibilitychange", vis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, [playing]);

  // "Watch the story" links (href="#story-film") start the film.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.(`a[href="#${id}"]`);
      if (a) window.setTimeout(play, 450);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [id, play]);

  useEffect(() => {
    const onFs = () => setFull(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const wake = () => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 2600);
  };
  useEffect(() => () => window.clearTimeout(idleTimer.current), []);

  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.().catch(() => {});
  };

  const timeAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * DURATION;
  };
  const onBarDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragging.current = true;
    bar.current?.setPointerCapture(e.pointerId);
    setStarted(true);
    seek(timeAt(e.clientX));
  };
  const onBarMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const v = timeAt(e.clientX);
    const r = bar.current!.getBoundingClientRect();
    setHover({ x: Math.max(40, Math.min(r.width - 40, e.clientX - r.left)), t: v });
    if (dragging.current) seek(v);
  };
  const onBarUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    bar.current?.releasePointerCapture?.(e.pointerId);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement).tagName;
    const onButton = tag === "BUTTON" || tag === "A";
    const k = e.key.toLowerCase();
    if ((k === " " && !onButton) || k === "k") {
      e.preventDefault();
      toggle();
    } else if (k === "arrowright" || k === "arrowleft") {
      e.preventDefault();
      setStarted(true);
      seek(tRef.current + (k === "arrowright" ? 5 : -5));
    } else if (k === "home" || k === "end") {
      e.preventDefault();
      setStarted(true);
      seek(k === "home" ? 0 : DURATION);
    } else if (k === "m") setMuted((m) => !m);
    else if (k === "f") fullscreen();
    else return;
    wake();
  };

  const scene = sceneAt(t);
  const ended = started && t >= DURATION && !playing;
  const showChrome = !playing || !idle;
  const progress = (t / DURATION) * 100;

  return (
    <div className={cn("@container/film", className)}>
      <div
        ref={root}
        id={id}
        role="region"
        aria-roledescription="video"
        aria-label="The story of KOIN — a 1 minute 22 second film"
        tabIndex={-1}
        onKeyDown={onKey}
        onPointerMove={wake}
        className={cn(
          "group/film relative scroll-mt-24 overflow-hidden rounded-[18px] bg-black shadow-[0_50px_100px_-40px_rgb(15_20_18/0.5),0_0_0_1px_rgb(15_20_18/0.06)] outline-none @max-[639px]/film:rounded-[14px]",
          full && "flex items-center justify-center rounded-none",
          playing && idle && "cursor-none",
        )}
      >
        <div className={cn("relative w-full", full && "max-h-dvh max-w-[calc(100dvh*16/9)]")}>
          <button type="button" className="block w-full cursor-pointer text-left" onClick={toggle} tabIndex={-1} aria-hidden>
            <FilmStage t={t} captions={started} liftCaptions={started && showChrome} />
          </button>

          {/* Poster */}
          {!started && (
            <div className="pointer-events-none absolute inset-0 z-[3] flex flex-col justify-end bg-gradient-to-t from-ivory via-ivory/50 via-35% to-transparent to-65% p-5 text-ink @max-[519px]/film:hidden @[640px]/film:p-9">
              <p className="text-[11px] font-semibold tracking-[0.18em] text-emerald-700 uppercase @[640px]/film:text-[12px]">A short film · {formatTime(DURATION)}</p>
              <p className="mt-1.5 font-serif text-[26px] leading-[1.02] @[640px]/film:text-[52px]">The story of KOIN</p>
              <p className="mt-2 hidden max-w-md text-[15px] text-sand-600 @[640px]/film:block">One person&rsquo;s journey from a first visit to the heart of a fellowship.</p>
            </div>
          )}

          {!started && (
            <p className="pointer-events-none absolute top-3 left-3 z-[3] rounded-full bg-ivory/85 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-sm backdrop-blur @[520px]/film:hidden">
              The story of KOIN · {formatTime(DURATION)}
            </p>
          )}

          {/* Big play / replay */}
          {!playing && (
            <div className="pointer-events-none absolute inset-0 z-[4] grid place-items-center">
              {ended ? (
                <div className="pointer-events-auto flex flex-col items-center gap-3 rounded-2xl bg-black/70 px-6 py-5 text-[#eceee9] backdrop-blur-md @max-[519px]/film:mb-12 @max-[519px]/film:bg-transparent @max-[519px]/film:p-0 @max-[519px]/film:backdrop-blur-none">
                  <button type="button" onClick={play} className="inline-flex items-center gap-2 rounded-full bg-[#f6f3ec] px-5 py-2.5 text-[14px] font-semibold text-[#0f1412] transition-transform hover:scale-[1.03]">
                    <RotateCcw className="size-4" /> Watch again
                  </button>
                  <Link href="/signup" className="text-[13px] font-medium text-[#a9cdb9] hover:underline @max-[519px]/film:hidden">
                    Register your church →
                  </Link>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={play}
                  aria-label={started ? "Play film" : "Play the story of KOIN"}
                  className="pointer-events-auto group/play relative grid size-16 place-items-center rounded-full bg-emerald-600 text-white shadow-[0_20px_50px_-12px_rgb(14_90_70/0.6)] transition-transform duration-300 hover:scale-105 @[640px]/film:size-[88px] dark:bg-[#eceee9] dark:text-[#0e5a46]"
                >
                  <span className="absolute inset-0 animate-ping rounded-full bg-emerald-500/30 [animation-duration:2.4s] motion-reduce:hidden dark:bg-white/25" aria-hidden />
                  <Play className="relative ml-1 size-6 fill-current @[640px]/film:size-8" />
                </button>
              )}
            </div>
          )}

          {/* Controls */}
          <div
            className={cn(
              "absolute inset-x-0 bottom-0 z-[5] bg-gradient-to-t from-black/65 via-black/30 to-transparent px-2.5 pt-6 pb-1 text-white @[520px]/film:px-3 @[520px]/film:pt-10 @[520px]/film:pb-2.5 transition-opacity duration-300 @[640px]/film:px-5 @[640px]/film:pb-4",
              started && showChrome ? "opacity-100" : "opacity-0 focus-within:opacity-100",
              !started && "pointer-events-none focus-within:pointer-events-auto",
            )}
          >
            <div
              ref={bar}
              role="slider"
              tabIndex={0}
              aria-label="Seek"
              aria-valuemin={0}
              aria-valuemax={Math.round(DURATION)}
              aria-valuenow={Math.round(t)}
              aria-valuetext={`${formatTime(t)} of ${formatTime(DURATION)} — ${SCENES[scene]!.chapter}`}
              data-testid="film-progress"
              data-time={t.toFixed(2)}
              onPointerDown={onBarDown}
              onPointerMove={onBarMove}
              onPointerUp={onBarUp}
              onPointerCancel={onBarUp}
              onPointerLeave={() => setHover(null)}
              className="group/bar relative flex h-5 cursor-pointer touch-none items-center"
            >
              <div className="relative flex h-[3px] w-full gap-[3px] transition-[height] duration-200 group-hover/bar:h-[5px] group-focus-visible/bar:h-[5px]">
                {SCENES.map((s) => {
                  const p = Math.max(0, Math.min(1, (t - s.start) / (s.end - s.start)));
                  return (
                    <span key={s.id} className="relative h-full overflow-hidden rounded-full bg-white/25" style={{ flex: s.end - s.start }}>
                      <span className="absolute inset-y-0 left-0 rounded-full bg-[#f2c27a]" style={{ width: `${p * 100}%` }} />
                    </span>
                  );
                })}
              </div>
              <span
                className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_4px_rgb(242_194_122/0.35)] transition-transform group-hover/bar:scale-110"
                style={{ left: `${progress}%` }}
                aria-hidden
              />
              {hover && (
                <span className="pointer-events-none absolute bottom-6 -translate-x-1/2 rounded-md bg-black/80 px-2 py-1 text-[11px] whitespace-nowrap text-white" style={{ left: hover.x }} aria-hidden>
                  {formatTime(hover.t)} · {SCENES[sceneAt(hover.t)]!.chapter}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-1 @[640px]/film:gap-2">
              <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="grid size-9 place-items-center rounded-full hover:bg-white/15">
                {playing ? <Pause className="size-[18px] fill-current" /> : <Play className="size-[18px] fill-current" />}
              </button>
              <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Turn sound on" : "Turn sound off"} aria-pressed={!muted} className="grid size-9 place-items-center rounded-full hover:bg-white/15">
                {muted ? <VolumeX className="size-[18px]" /> : <Volume2 className="size-[18px]" />}
              </button>
              <span className="ml-1 text-[12px] text-white/85 tabular-nums" aria-live="off">
                {formatTime(t)} <span className="text-white/50">/ {formatTime(DURATION)}</span>
              </span>
              <span className="ml-3 hidden truncate text-[12px] text-white/70 @[640px]/film:inline">{SCENES[scene]!.chapter}</span>
              <span className="flex-1" />
              <a href={FILM_SRC} download aria-label="Download the film (MP4)" className="hidden size-9 place-items-center rounded-full hover:bg-white/15 @[480px]/film:grid">
                <Download className="size-[18px]" />
              </a>
              <button type="button" onClick={fullscreen} aria-label={full ? "Exit full screen" : "Full screen"} className="grid size-9 place-items-center rounded-full hover:bg-white/15">
                {full ? <Minimize className="size-[18px]" /> : <Maximize className="size-[18px]" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Captions under the picture on small screens */}
      {started && (
        <div className="@[640px]/film:hidden" aria-hidden>
          <FilmCaption t={t} />
        </div>
      )}

      {/* Chapters + screen-reader transcript of the current scene */}
      <p className="sr-only" aria-live="polite">
        {started ? `${SCENES[scene]!.chapter}. ${SCENES[scene]!.headline} ${SCENES[scene]!.body}` : ""}
      </p>
      <ol className="scrollbar-none mt-4 flex gap-1.5 overflow-x-auto pb-1" aria-label="Chapters">
        {SCENES.map((s, i) => {
          const current = started && i === scene;
          return (
            <li key={s.id} className="shrink-0">
              <button
                type="button"
                onClick={() => {
                  setStarted(true);
                  seek(s.start);
                  setPlaying(true);
                }}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] transition-colors",
                  current ? "border-emerald-600 bg-emerald-600 text-white dark:text-ink" : "border-sand-200 bg-surface/70 text-sand-600 hover:border-sand-300 hover:text-ink",
                )}
              >
                <span className={cn("tabular-nums", current ? "opacity-70" : "text-sand-400")}>{String(i + 1).padStart(2, "0")}</span>
                {s.chapter}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
